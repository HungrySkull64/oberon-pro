'use strict';
// "Blend into the next song": overlaps a clip with the one after it on its
// track, in step if both have a steady beat. The sums are in blend-math.js.

const nextOnTrack = (c) =>
  tl.clips.filter((x) => x.track === c.track && x.start >= clipEnd(c) - 1e-6).sort((a, b) => a.start - b.start)[0];

async function blendWithNext(c) {
  const next = nextOnTrack(c);
  if (!next || !hasSound(c) || !hasSound(next)) {
    setStatusHint('To blend, put another song after this one on the same track');
    return;
  }
  if (trackLocked(c.track)) return;
  setStatusHint('Finding the tempo of both songs…');
  await Promise.all([findTempo(c.m), findTempo(next.m)]);
  // Finding it can take a moment: the edit may have changed since.
  if (!tl.clips.includes(c) || nextOnTrack(c) !== next) return;
  const inStep = steadyBeat(c.m) && steadyBeat(next.m);
  // Without beats to go by, a plain crossfade as long as one at 120 would be.
  const plain = { bpm: 120, first: 0 };
  const as = (x) => (inStep ? x : { ...x, m: { ...x.m, beat: plain } });
  const plan = planBlend(as(c), as(next), musicOf(c.m), musicOf(next.m));
  if (!plan) {
    setStatusHint('These clips are too short to blend');
    return;
  }
  commit();
  if (c.link || next.link) closeUp(c, next);
  else overlapClips(c, next, plan);
  Object.assign(next, { tin: plan.len, tinKind: inStep ? 'beat' : 'dissolve', tinAt: 50 });
  timelineChanged();
  programSeek(Math.max(0, next.start - plan.len / 2 - 2));
  setStatusHint(blendMessage(c.m, next.m, plan.len, inStep));
}

const musicOf = (m) => (m.peaks ? musicSpan(m.peaks, WAVE_PER_SECOND) : [0, mediaLength(m)]);

function blendMessage(a, b, len, inStep) {
  const over = `over ${len.toFixed(1)} s`;
  if (inStep) return `Blended ${over}, from ${tempoText(a.beat.bpm)} to ${tempoText(b.beat.bpm)}, beats in step`;
  const unsure = steadyBeat(a) ? b : a;
  return `Crossfaded ${over}. No steady beat found in ${unsure.name}; set its tempo in the Sound panel to match beats`;
}

// Trims both clips as planned and brings the second, and what follows it on the
// track, up against the first.
function overlapClips(a, b, plan) {
  const oldEnd = clipEnd(b);
  a.out = plan.out;
  b.in = plan.in;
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
