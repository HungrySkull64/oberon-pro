'use strict';
// Puts the touch-up of a stack on the timeline: lines the layers up, takes the cuts out
// of all of them at once, so they stay in step, and finishes each one. All of it is
// ordinary cuts, moves, effects and keyframes. No page elements here.

const QUIET_BY = 18; // dB a microphone goes down while its person isn't talking
const QUIET_FADE = 0.12; // seconds

// Moves a layer's clips `by` seconds. A clip starts on a frame, so what is left over is
// made up for in where its sound starts: a frame later if there is none before that.
function moveInStep(clips, by) {
  const sounds = clips.filter((c) => !takesEffects(c, 'video') && !playsOtherwise(c));
  const wanted = Math.min(...clips.map((c) => c.start)) + by;
  let rest = snapFrame(wanted) - wanted;
  if (sounds.some((c) => c.in + rest < -1e-6)) rest += frameDur();
  for (const c of clips) c.start = snapFrame(c.start + by + rest);
  for (const c of sounds) {
    const out = c.out + rest;
    Object.assign(c, { in: Math.max(0, c.in + rest), out: out > mediaLength(c.m) ? out - frameDur() : out });
  }
}

// Takes [from, to) out of every clip in `ids` and closes the gap. New pieces join `ids`.
function cutThrough(ids, from, to) {
  const own = () => tl.clips.filter((c) => ids.has(c.id));
  for (const t of [from, to]) for (const c of own()) if (crosses(c, t)) ids.add(splitClip(c, t).id);
  tl.clips = tl.clips.filter((c) => !(ids.has(c.id) && c.start >= from - 1e-6 && clipEnd(c) <= to + 1e-6));
  for (const c of own()) if (c.start >= to - 1e-6) c.start = snapFrame(c.start - (to - from));
}

// Cuts on frames, in seconds of the timeline, the last first.
const framedCuts = (cuts, base) =>
  joinedCuts(cuts)
    .map(([a, b]) => [snapFrame(base + a), snapFrame(base + b)])
    .filter(([a, b]) => b - a >= frameDur() / 2)
    .reverse();

// The clip's volume brought down in the given stretches of the stack.
function quietened(c, stretches, base) {
  return stretches.reduce((effects, [from, to]) => {
    const [x, y] = [Math.max(c.start, base + from), Math.min(clipEnd(c), base + to)];
    if (y - x < 3 * QUIET_FADE) return effects;
    const [a, b] = mediaSpan(c, x, y);
    const fade = QUIET_FADE * speedOf(c);
    const [before, after] = [volumeAt(effects, a), volumeAt(effects, b)];
    return withVolumePart(effects, a, b, [
      [a, a > c.in + 1e-6 ? before : before - QUIET_BY],
      [a + fade, before - QUIET_BY],
      [b - fade, after - QUIET_BY],
      [b, after],
    ]);
  }, c.effects);
}

// Takes the dead air out of a layer's sound. Nothing moves, so all stay in step. Its
// picture is cut in the same places, so each piece keeps its own half to move with.
function clearAir({ picture, sound }, stretches, base, ids) {
  const own = new Set([picture, sound].filter(Boolean).map((c) => c.id));
  for (const [from, to] of stretches) {
    const [a, b] = [snapFrame(base + from), snapFrame(base + to)];
    for (const t of [a, b])
      for (const c of tl.clips.filter((x) => own.has(x.id) && crosses(x, t))) own.add(splitClip(c, t).id);
    const inIt = (c) => c.track === sound.track && c.start >= a - 1e-6 && clipEnd(c) <= b + 1e-6;
    tl.clips = tl.clips.filter((c) => !(own.has(c.id) && inIt(c)));
  }
  for (const id of own) ids.add(id);
}

// The clip's effects with Opacity turning it on and off for the shots.
function switched(c, times, base) {
  const e = makeEffect('opacity');
  const keys = times.map(({ at, shown }) => ({
    t: Math.max(c.in, Math.min(c.out, mediaTime(c, snapFrame(base + at)))),
    v: shown ? 100 : 0,
    ease: 'hold',
  }));
  return withKeys([...c.effects.filter((x) => x.type !== 'opacity'), e], e.id, 'amount', keys);
}

function finishLayer(l, stack, look) {
  const { picture, sound, frame, voice } = l;
  if (picture && look.frame && frame) picture.effects = withFresh(picture.effects, makeEffect('backdrop', frame));
  const times = picture && look.switch ? shownTimes(l, stack.pictures, stack.shots) : [];
  if (times.length) picture.effects = switched(picture, times, stack.base);
  if (!sound) return;
  if (l.role === 'copy' && look.quiet) sound.disabled = true;
  if (l.role !== 'talk') return;
  if (look.voice && voice) sound.effects = withFresh(sound.effects, voice);
  if (!look.quiet || !stack.podcast) return;
  // What is taken out needn't be quiet.
  const stays = ([a, b]) => !l.air.some(([x, y]) => x < b && y > a);
  sound.effects = quietened(sound, quietTimes(l).filter(stays), stack.base);
}

// Music under it isn't cut. It ends as much sooner as the rest got shorter.
function shortenMusic(c, by, fade) {
  const end = Math.max(c.start + frameDur(), snapFrame(clipEnd(c) - by));
  Object.assign(c, trimmedTo(c, undefined, end));
  if (fade) Object.assign(c, { tout: Math.min(TOUCH_FADE, clipLen(c) / 2), toutKind: 'dissolve' });
}

// stack: { layers, base, podcast, pictures, shots } with each layer's clips (picture, sound), `by`
// (seconds to move it), frame and voice. look: { lineUp, frame, voice, quiet, air, switch, fade }.
// Gives the stretch of timeline the result takes: [from, to].
function touchUpStack(stack, cuts, look) {
  const { layers } = stack;
  const clipsIn = (list) => list.flatMap((l) => [l.picture, l.sound].filter(Boolean));
  const all = clipsIn(layers);
  const before = new Set(all.map((c) => c.id));
  const tracks = new Set(all.map((c) => c.track));
  const end = Math.max(...all.map(clipEnd));
  const after = tl.clips.filter(
    (c) => !before.has(c.id) && tracks.has(c.track) && unlocked(c) && c.start >= end - 1e-6,
  );
  if (look.lineUp) for (const l of layers) moveInStep(clipsIn([l]), l.by);
  for (const l of layers) {
    l.air = look.air && stack.podcast && l.role === 'talk' && l.sound ? deadAir(l, layers) : [];
    finishLayer(l, stack, look);
  }
  const spans = framedCuts(cuts, stack.base);
  const music = clipsIn(layers.filter((l) => l.role === 'music'));
  const ids = new Set(clipsIn(layers.filter((l) => l.role !== 'music')).map((c) => c.id));
  const others = new Set(tl.clips.filter((c) => !ids.has(c.id)).map((c) => c.id));
  for (const l of layers) if (l.air.length) clearAir(l, l.air, stack.base, ids);
  for (const [a, b] of spans) cutThrough(ids, a, b);
  const gone = spans.reduce((sum, [a, b]) => sum + b - a, 0);
  if (gone > 0) for (const c of music) shortenMusic(c, gone, look.fade);
  dropSlivers();
  const pieces = tl.clips.filter((c) => !others.has(c.id));
  const to = Math.max(stack.base, ...pieces.map(clipEnd));
  if (look.fade) fadeOutAt(pieces, to);
  const done = [...pieces, ...music];
  const last = Math.max(...done.map(clipEnd));
  for (const c of after) c.start = snapFrame(c.start + last - end);
  tl.selected = new Set(done.map((c) => c.id));
  return [Math.min(...done.map((c) => c.start)), last];
}
