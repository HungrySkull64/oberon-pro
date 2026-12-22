'use strict';
// Beat blend: a crossfade between two songs in which both play in step. While
// they overlap, the tempo glides from the first song's to the second's, and each
// is stretched to follow it, so every beat of one lands on a beat of the other.
// Outside the overlap both play untouched. No page elements here
// (test/blend.test.js); stretch.js does the stretching.
//
// A song's beats are kept on its media: m.beat = { bpm, first, sure, mine },
// first being the seconds to the start of a bar (see tempo.js).
// The blend itself is only the arriving clip's transition: tinKind 'beat' and
// its length, tin. Everything else is worked out from there each time, so it
// stays in step when clips are moved or trimmed.

const SOUND_TRANSITIONS = [
  ['dissolve', 'Crossfade'],
  ['beat', 'Beat blend'],
];
const SHORTEST_BLEND = 4; // seconds a crossfade gets at least when it is made a beat blend
const BLEND_BEATS = [32, 16, 8, 4]; // lengths a new blend is given, the longest that fits
const LONGEST_NEW_BLEND = 12; // seconds

const beatOf = (c) => (c.m.beat && c.m.beat.bpm > 0 ? c.m.beat : null);
const nearestTurn = (x) => x - Math.round(x); // -0.5..0.5

// Songs at 70 and 140 beats a minute are already in step, every other beat. This is
// what to count the second song's beats by: 0.5, 1 or 2.
function countBeatsBy(bpmA, bpmB) {
  const off = (k) => Math.abs(Math.log2((bpmB * k) / bpmA));
  return [1, 0.5, 2].reduce((best, k) => (off(k) < off(best) - 1e-9 ? k : best));
}

// Beats gone by, u (0..1) of the way through a blend `len` seconds long, as the
// tempo goes from bpmA to bpmB. `lean` speeds the middle up or down a touch.
function blendBeats(u, len, bpmA, bpmB, lean = 0) {
  const nudge = (lean * (u - Math.sin(2 * Math.PI * u) / (2 * Math.PI))) / 2;
  return (len / 60) * (bpmA * u + ((bpmB - bpmA) * u * u) / 2 + nudge);
}

// The blend from clip a into clip b, which starts where a ends, or null if it is
// an ordinary crossfade: { from, to } on the timeline, and a(t) and b(t), where
// each song is in its media at timeline time t.
function beatBlend(a, b) {
  const [beatA, beatB] = [beatOf(a), beatOf(b)];
  if (b.tinKind !== 'beat' || !(b.tin > 0) || !beatA || !beatB) return null;
  const len = b.tin;
  const { from, to } = transitionSpan({ clip: b, side: 'tin' });
  // Too short to finish arriving before it leaves again: a plain crossfade.
  if (a.tin > 0 && prevAdjacent(a) && transitionSpan({ clip: a, side: 'tin' }).to > from + 1e-6) return null;
  const bpmA = beatA.bpm;
  const bpmB = beatB.bpm * countBeatsBy(beatA.bpm, beatB.bpm);
  const startA = mediaTime(a, from);
  const endB = mediaTime(b, to);
  // The beat count has to come out right for both songs; the tempo leans to make it.
  const beatsIn = ((startA - beatA.first) * bpmA) / 60;
  const beatsOut = ((endB - beatB.first) * bpmB) / 60;
  const short = nearestTurn(beatsOut - beatsIn - blendBeats(1, len, bpmA, bpmB));
  const lean = (short * 120) / len;
  // So short that the tempo would lurch: better a plain crossfade.
  if (Math.abs(lean) > bpmA / 3) return null;
  const beats = (t) => blendBeats((t - from) / len, len, bpmA, bpmB, lean);
  const all = beats(to);
  return {
    from,
    to,
    a: (t) => startA + (beats(t) * 60) / bpmA,
    b: (t) => endB - ((all - beats(t)) * 60) / bpmB,
  };
}

// The stretches of clip c that are bent by a blend: [{ from, to, at(t) }].
function bentParts(c) {
  const before = c.tin > 0 && prevAdjacent(c);
  const after = nextAdjacent(c);
  const arriving = before && beatBlend(before, c);
  const leaving = after && beatBlend(c, after);
  return [arriving && { ...arriving, at: arriving.b }, leaving && { ...leaving, at: leaving.a }].filter(Boolean);
}

// Where in its media clip c's sound is at timeline time t.
function soundTime(c, t, parts = bentParts(c)) {
  const p = parts.find((x) => t >= x.from && t <= x.to);
  return p ? p.at(t) : mediaTime(c, t);
}

// Makes the sound's transition at the start of clip c a crossfade or a beat blend.
function setSoundStyle(c, style) {
  c.tinKind = style;
  if (style === 'beat') c.tin = Math.max(c.tin, SHORTEST_BLEND);
}

// ---------- Making a new blend ----------

// How to blend song a into song b: where a should stop (out), where b should
// begin (in) and the blend's length. A blend needs music on both sides of the
// join, so songs used from end to end are trimmed just enough to overlap.
// spanA and spanB are the parts of each media that have any music in them.
function planBlend(a, b, spanA, spanB) {
  const bpmA = beatOf(a).bpm;
  const bpmB = beatOf(b).bpm * countBeatsBy(bpmA, beatOf(b).bpm);
  const most = Math.min(clipLen(a), clipLen(b)) / 2;
  const lengths = BLEND_BEATS.map((n) => (n * 120) / (bpmA + bpmB)).filter((s) => s <= LONGEST_NEW_BLEND);
  const len = lengths.find((s) => s <= most) ?? lengths.at(-1);
  if (len > most * 2) return null;
  const half = blendBeats(0.5, len, bpmA, bpmB);
  const afterOut = ((blendBeats(1, len, bpmA, bpmB) - half) * 60) / bpmA;
  const beforeIn = (half * 60) / bpmB;
  // On whole frames, so the join stays on one.
  const out = a.in + Math.floor((Math.min(a.out, spanA[1] - afterOut) - a.in) * project.fps + 1e-6) / project.fps;
  const first = Math.max(b.in, spanB[0] + beforeIn);
  // b starts a little later still, so that bars line up and not only beats.
  const beatsA = ((out - beatOf(a).first) * bpmA) / 60 + blendBeats(1, len, bpmA, bpmB) - half;
  const beatsB = (t) => ((t + len / 2 - beatOf(b).first) * bpmB) / 60;
  const wait = (((beatsA - beatsB(first)) % 4) + 4) % 4;
  const start = first + (wait > 3.98 ? 0 : (wait * 60) / bpmB);
  if (out - a.in < len / 2 || b.out - start < len / 2) return null;
  return { out, in: start, len };
}

// The part of a sound that isn't silence or its last fading moments, in
// seconds, from its waveform.
function musicSpan(peaks, perSecond) {
  const loud = peaks.reduce((most, p) => Math.max(most, p), 0) * 0.1;
  const first = peaks.findIndex((p) => p >= loud);
  const last = peaks.findLastIndex((p) => p >= loud);
  return [Math.max(0, first) / perSecond, (last + 1) / perSecond];
}
