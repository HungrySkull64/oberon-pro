'use strict';
// "Blend into the next song": overlaps a clip with the one after it on its
// track, in step if both have a steady beat. The sums are in blend-math.js.

const nextOnTrack = (c) =>
  tl.clips.filter((x) => x.track === c.track && x.start >= clipEnd(c) - 1e-6).sort((a, b) => a.start - b.start)[0];

const hasSteadyBeat = (c) => !isUneven(c) && !!steadyBeat(c.m);

// Mixes clip c into the next one: `style` is a type from SOUND_TRANSITIONS.
async function blendWithNext(c, style = 'smart') {
  const next = nextOnTrack(c);
  if (!next || !hasSound(c) || !hasSound(next)) {
    setStatusHint('To blend, put another song after this one on the same track');
    return;
  }
  if (trackLocked(c.track)) return;
  setStatusHint('Listening to both songs…');
  await Promise.all([findTempo(c.m), findTempo(next.m)]);
  // Finding the tempo can take a moment: the edit may have changed since.
  if (!tl.clips.includes(c) || nextOnTrack(c) !== next) return;
  const inStep = [c, next].every(hasSteadyBeat);
  // Without beats to go by, a plain crossfade as long as one at 120 would be.
  const plain = { bpm: 120, first: 0 };
  const as = (x) => asHeard(inStep ? x : { ...x, m: { ...x.m, beat: plain } });
  const wanted = inStep ? SOUND_TRANSITION_BY_TYPE.get(style).mix : 'smooth';
  const plan = planBlend(as(c), as(next), songOf(as(c)), songOf(as(next)), wanted);
  if (!plan) {
    setStatusHint('These clips are too short to blend');
    return;
  }
  commit();
  if ([c, next].some((x) => x.link || isUneven(x))) closeUp(c, next);
  else overlapClips(c, next, plan);
  Object.assign(next, { tin: plan.len, tinKind: 'beat', tinMix: plan.mix, tinAt: plan.at, tinPace: 'even' });
  if (!inStep) setSoundStyle(next, 'dissolve');
  pickTransition({ clip: next, side: 'tin' });
  timelineChanged();
  programSeek(Math.max(0, transitionSpan({ clip: next, side: 'tin' }).from - 2));
  followPlayhead();
  setStatusHint(blendMessage(c, next, plan, inStep));
}

// A clip as if its media played at the clip's speed to begin with, for planning in
// seconds as they are heard.
function asHeard(c) {
  const by = speedOf(c);
  const { bpm, first } = c.m.beat;
  const m = { ...c.m, beat: { ...c.m.beat, bpm: bpm * by, first: first / by } };
  return { ...c, m, in: c.in / by, out: c.out / by, speed: 1, by };
}

// What planBlend needs to know of the song in a clip (see asHeard).
function songOf({ m, by }) {
  if (!m.peaks) return { span: [0, mediaLength(m) / by], bars: [] };
  const perSecond = WAVE_PER_SECOND * by;
  const span = musicSpan(m.peaks, perSecond);
  return { span, bars: barLevels(m.peaks, perSecond, m.beat, span) };
}

function blendMessage(a, b, { len, mix }, inStep) {
  const over = `${len.toFixed(1)} s`;
  if ([a, b].some(isUneven)) return `Crossfade, ${over}. Only songs at one speed can be kept in step`;
  if (!inStep) {
    const unsure = steadyBeat(a.m) ? b.m : a.m;
    return `Crossfade, ${over}. No steady beat found in ${unsure.name}; set its tempo in the Sound panel to match beats`;
  }
  const tempos = `${tempoText(heardBpm(a))} into ${tempoText(heardBpm(b))}`;
  return `${SOUND_TRANSITION_BY_TYPE.get(mix).name}, ${over}: ${tempos}. Press Space to hear it`;
}

// Trims both clips as planned (in seconds as heard) and brings the second, and what follows it on the
// track, up against the first.
function overlapClips(a, b, plan) {
  const oldEnd = clipEnd(b);
  // The cut goes on the frame just before the bar line, for both songs alike.
  const long = plan.out - a.in / speedOf(a);
  const early = long - Math.floor(long * project.fps + 1e-6) / project.fps;
  a.out = (plan.out - early) * speedOf(a);
  b.in = Math.max(0, plan.in - early) * speedOf(b);
  b.out = b.in + (Math.floor(clipLen(b) * project.fps + 1e-6) / project.fps) * speedOf(b);
  b.start = snapFrame(clipEnd(a));
  slideAfter(b, oldEnd, snapFrame(oldEnd) - snapFrame(clipEnd(b)));
}

// Closes the gap before b. Clips with a picture linked to them are not trimmed.
function closeUp(a, b) {
  const by = b.start - clipEnd(a);
  if (by < 1e-6) return;
  const half = linkedClip(b);
  if (half && !roomBefore(half, by, new Set([b]))) return;
  const oldEnd = clipEnd(b);
  for (const c of [b, half]) if (c) c.start = snapFrame(c.start - by);
  slideAfter(b, oldEnd, by);
}

function slideAfter(b, oldEnd, by) {
  for (const c of tl.clips)
    if (c.track === b.track && c !== b && !c.link && c.start >= oldEnd - 1e-6) c.start = snapFrame(c.start - by);
}
