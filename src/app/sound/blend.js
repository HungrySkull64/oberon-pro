'use strict';
// "Blend into the next song": overlaps a clip with the one after it on its
// track, in step if both have a steady beat. The sums are in blend-math.js.

const nextOnTrack = (c) =>
  tl.clips.filter((x) => x.track === c.track && x.start >= clipEnd(c) - 1e-6).sort((a, b) => a.start - b.start)[0];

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
  const inStep = steadyBeat(c.m) && steadyBeat(next.m);
  // Without beats to go by, a plain crossfade as long as one at 120 would be.
  const plain = { bpm: 120, first: 0 };
  const as = (x) => (inStep ? x : { ...x, m: { ...x.m, beat: plain } });
  const wanted = inStep ? SOUND_TRANSITION_BY_TYPE.get(style).mix : 'smooth';
  const plan = planBlend(as(c), as(next), songOf(as(c).m), songOf(as(next).m), wanted);
  if (!plan) {
    setStatusHint('These clips are too short to blend');
    return;
  }
  commit();
  if (c.link || next.link) closeUp(c, next);
  else overlapClips(c, next, plan);
  Object.assign(next, { tin: plan.len, tinKind: 'beat', tinMix: plan.mix, tinAt: plan.at, tinPace: 'even' });
  if (!inStep) setSoundStyle(next, 'dissolve');
  pickTransition({ clip: next, side: 'tin' });
  timelineChanged();
  programSeek(Math.max(0, transitionSpan({ clip: next, side: 'tin' }).from - 2));
  followPlayhead();
  setStatusHint(blendMessage(c.m, next.m, plan, inStep));
}

// What planBlend needs to know of a song.
function songOf(m) {
  if (!m.peaks) return { span: [0, mediaLength(m)], bars: [] };
  const span = musicSpan(m.peaks, WAVE_PER_SECOND);
  return { span, bars: barLevels(m.peaks, WAVE_PER_SECOND, m.beat, span) };
}

function blendMessage(a, b, { len, mix }, inStep) {
  const over = `${len.toFixed(1)} s`;
  if (!inStep) {
    const unsure = steadyBeat(a) ? b : a;
    return `Crossfade, ${over}. No steady beat found in ${unsure.name}; set its tempo in the Sound panel to match beats`;
  }
  const tempos = `${tempoText(a.beat.bpm)} into ${tempoText(b.beat.bpm)}`;
  return `${SOUND_TRANSITION_BY_TYPE.get(mix).name}, ${over}: ${tempos}. Press Space to hear it`;
}

// Trims both clips as planned and brings the second, and what follows it on the
// track, up against the first.
function overlapClips(a, b, plan) {
  const oldEnd = clipEnd(b);
  // The cut goes on the frame just before the bar line, for both songs alike.
  const long = plan.out - a.in;
  const early = long - Math.floor(long * project.fps + 1e-6) / project.fps;
  a.out = plan.out - early;
  b.in = Math.max(0, plan.in - early);
  b.out = b.in + Math.floor(clipLen(b) * project.fps + 1e-6) / project.fps;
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
