'use strict';
// Looks at the clips that Touch up is to work on together: makes them the layers of a
// stack, and finds out how far they are out of step and what each one is.
//
// A stack is { layers, base, seconds, peaks, podcast, pictures, shots }. A layer is what
// stack.js says, with its clips (`picture`, `sound`, and `clip`, the one it goes by), its
// `track`, `by`: the seconds it has to move to be in step, `sure` of that, and the
// `frame` and `voice` effects it can get. Its words are first kept in seconds of its media.

function layerOf(clip) {
  const { picture, sound } = touchHalves(clip);
  const goesBy = sound || picture || clip;
  const { video } = clip.m.info || {};
  const placed = picture?.effects.some((e) => ['transform', 'reframe', 'opacity', 'backdrop'].includes(e.type));
  return {
    ...{ picture: picture || (sound ? null : clip), sound, clip: goesBy, track: goesBy.track },
    ...{ pictured: !!picture, placed, by: 0, sure: false, heard: null, voice: undefined },
    frame: picture && !placed && video && clip.m.kind === 'video' ? framing(video, project) : null,
  };
}

// The selected clips as layers, a picture with its sound being one.
function selectedLayers() {
  const layers = [];
  for (const c of selectedClips()) if (!layers.some((l) => [l.picture, l.sound].includes(c))) layers.push(layerOf(c));
  return layers;
}

// Why these can't be touched up together, or null.
function stackTrouble(layers) {
  const clips = layers.flatMap((l) => [l.picture, l.sound].filter(Boolean));
  if (clips.some((c) => isSequence(c.m))) return "A placed sequence can't be touched up. Open it and select its clips";
  if (clips.some((c) => c.back)) return "A clip that plays backwards can't be touched up";
  if (clips.some((c) => c.m.missing)) return 'The file of one of these clips is missing';
  if (clips.some((c) => trackLocked(c.track))) return 'One of these clips is on a locked track';
  if (!layers.some((l) => l.sound)) return 'None of these clips has sound to go by';
  if (layers.some((l) => l.sound && !l.sound.m.peaks)) return 'Still reading their sound: try again in a moment';
  const [from, to] = [Math.min(...clips.map((c) => c.start)), Math.max(...clips.map(clipEnd))];
  const tracks = new Set(clips.map((c) => c.track));
  const between = tl.clips.find(
    (c) => tracks.has(c.track) && !clips.includes(c) && c.start < to - 1e-6 && clipEnd(c) > from + 1e-6,
  );
  return between ? `${clipName(between)} lies between them: select it too` : null;
}

// Works out where each layer lies, moved into step or not, and what is heard when.
function placeStack() {
  const { stack, how } = touch;
  if (!stack) return;
  const by = (l) => (how.lineUp && touch.look.lineUp ? l.by : 0);
  for (const l of stack.layers) {
    l.from = Math.max(0, l.clip.start + by(l) - stack.base);
    l.to = l.from + clipLen(l.clip);
  }
  stack.seconds = Math.max(...stack.layers.map((l) => l.to));
  for (const l of stack.layers) {
    const c = { ...l.clip, start: l.from };
    l.peaks = peaksOnTime(c, stack.seconds, !!l.sound);
    l.words =
      l.sound &&
      l.heard &&
      l.heard.map((w, at) => ({ ...wordOnTime(c, w), at })).filter((w) => w.from >= l.from && w.from < l.to);
  }
  readStack(stack);
  touch.range = Object.assign(touch.range, [0, stack.seconds]);
  touch.peaks = stack.peaks;
}

const wordOnTime = (c, w) => {
  const [from, to] = timeSpan(c, w.from, w.to);
  return { ...w, from, to };
};

function peaksOnTime(c, seconds, heard) {
  const out = new Float32Array(Math.ceil(seconds * WAVE_PER_SECOND));
  if (!heard) return out;
  const end = Math.min(out.length, Math.floor(clipEnd(c) * WAVE_PER_SECOND));
  for (let i = Math.ceil(c.start * WAVE_PER_SECOND); i < end; i++)
    out[i] = c.m.peaks[Math.floor(mediaTime(c, i / WAVE_PER_SECOND) * WAVE_PER_SECOND)] || 0;
  return out;
}

// What each layer is, who talks when, and with whose picture.
function readStack(stack) {
  const { layers, seconds } = stack;
  sortLayers(layers, WAVE_PER_SECOND, seconds);
  findTurns(layers, WAVE_PER_SECOND, seconds);
  stack.podcast = isPodcast(layers);
  stack.peaks = loudestOf(
    layers.filter((l) => l.role !== 'music'),
    seconds,
  );
  stack.pictures = layers
    .filter((l) => l.pictured)
    .sort((a, b) => trackNumber(b.picture.track) - trackNumber(a.picture.track));
  const cameras = stack.pictures.filter((l) => l.role === 'talk');
  stack.shots = cameras.length > 1 && !stack.pictures.some((l) => l.placed) ? cameraShots(cameras) : [];
}

// How loud it is over all layers, each next to its own voice.
function loudestOf(layers, seconds) {
  const out = new Float32Array(Math.ceil(seconds * WAVE_PER_SECOND));
  for (const l of layers) {
    const { loud } = voiceOf(l, WAVE_PER_SECOND);
    l.peaks.forEach((p, i) => (out[i] = Math.max(out[i], Math.min(1, p / Math.max(0.01, loud)))));
  }
  return out;
}

// ---------- Lining up ----------

const IN_STEP = 0.012; // seconds nobody hears or sees
const NEAR_STEP = 4; // seconds of sound compared to be exact
const STEP_REACH = 0.03; // seconds the peaks can be wrong by

// Sets `by` and `sure` on the layers. First from their peaks, then exactly. The engine
// does the comparing (engine/core/src/line_up.rs), beside the window.
async function findSteps(stack) {
  const heard = stack.layers.filter((l) => l.sound && !playsOtherwise(l.sound) && l.role !== 'music');
  const steps = await ob.lineUp(
    heard.map((l) => ({
      peaks: l.peaks,
      loud: voiceOf(l, WAVE_PER_SECOND).loud,
      from: l.from,
      to: l.to,
      track: l.track,
    })),
    WAVE_PER_SECOND,
  );
  const exact = [];
  const byOf = async (i) => {
    const { by, sure, beside } = steps[i];
    if (beside === undefined) return by;
    exact[i] ??= byOf(beside).then(async (first) => {
      const about = by - steps[beside].by;
      return first + about + (await stepLeft(stack, heard[beside], heard[i], about));
    });
    return sure ? exact[i] : 0;
  };
  for (const [i, l] of heard.entries()) Object.assign(l, { by: await byOf(i), sure: steps[i].sure });
  stack.off = heard.some((l) => l.sure && Math.abs(l.by) > IN_STEP);
  // The first of them starts where the first one starts now.
  const first = Math.min(...stack.layers.map((l) => l.clip.start + l.by));
  stack.moved = stack.base - first;
  for (const l of stack.layers) l.by += stack.moved;
}

// What is still missing when b is moved `about` seconds, from the sound where both are loud.
async function stepLeft({ base }, a, b, about) {
  const from = Math.max(a.from, b.from + about);
  const to = Math.min(a.to, b.to + about) - NEAR_STEP;
  let best = [0, from];
  for (let t = from; t < to; t += 1) {
    const loud = Math.min(
      loudestIn(a.peaks, WAVE_PER_SECOND, t, t + NEAR_STEP),
      loudestIn(b.peaks, WAVE_PER_SECOND, t - about, t - about + NEAR_STEP),
    );
    if (loud > best[0]) best = [loud, t];
  }
  const x = await readClipSound(a.sound, base + best[1], NEAR_STEP);
  const y = await readClipSound(b.sound, base + best[1] - about, NEAR_STEP);
  return (x && y && (await ob.stepInSound(x, y, AUDIO_RATE, STEP_REACH))) || 0;
}

// Would the layers, once moved, lie over something else on their track?
function roomToLineUp({ layers }) {
  const own = layers.flatMap((l) => [l.picture, l.sound].filter(Boolean).map((c) => ({ c, by: l.by })));
  return !own.some(({ c, by }) =>
    own.some(
      (o) =>
        o.c !== c &&
        o.c.track === c.track &&
        o.c.start + o.by < clipEnd(c) + by - 0.05 &&
        clipEnd(o.c) + o.by > c.start + by + 0.05,
    ),
  );
}
