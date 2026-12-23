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
// its length, tin, and its way of mixing, tinMix (mixes.js). Everything else is
// worked out from there each time, so it stays in step when clips are moved or trimmed.

const BLEND_BEATS = [32, 16, 8, 4]; // lengths a new blend is given, the longest that fits
const LONGEST_NEW_BLEND = 16; // seconds
const ECHO_BEATS = 6; // how long the first song echoes on

const beatOf = (c) => (c.m.beat && c.m.beat.bpm > 0 ? c.m.beat : null);
// Its beats don't come evenly, or come last to first: nothing to keep in step with.
const isUneven = (c) => !!(c.ramp || c.back);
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
  if (b.tinKind !== 'beat' || b.tinMix === 'echo' || !(b.tin > 0) || !beatA || !beatB) return null;
  if ([a, b].some(isUneven)) return null;
  const len = b.tin;
  const { from, to } = transitionSpan({ clip: b, side: 'tin' });
  // Too short to finish arriving before it leaves again: a plain crossfade.
  if (a.tin > 0 && prevAdjacent(a) && transitionSpan({ clip: a, side: 'tin' }).to > from + 1e-6) return null;
  // The songs' own tempos, and the tempos heard at the speeds the clips play at.
  const [ownA, bpmA] = [beatA.bpm, beatA.bpm * speedOf(a)];
  const by = countBeatsBy(bpmA, beatB.bpm * speedOf(b));
  const [ownB, bpmB] = [beatB.bpm * by, beatB.bpm * by * speedOf(b)];
  const startA = mediaTime(a, from);
  const endB = mediaTime(b, to);
  // The beat count has to come out right for both songs; the tempo leans to make it.
  const beatsIn = ((startA - beatA.first) * ownA) / 60;
  const beatsOut = ((endB - beatB.first) * ownB) / 60;
  const short = nearestTurn(beatsOut - beatsIn - blendBeats(1, len, bpmA, bpmB));
  const lean = (short * 120) / len;
  // So short that the tempo would lurch: better a plain crossfade.
  if (Math.abs(lean) > bpmA / 3) return null;
  const beats = (t) => blendBeats((t - from) / len, len, bpmA, bpmB, lean);
  const all = beats(to);
  return {
    from,
    to,
    a: (t) => startA + (beats(t) * 60) / ownA,
    b: (t) => endB - ((all - beats(t)) * 60) / ownB,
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

// ---------- Making a new blend ----------

// How to mix song a into song b: where a should stop (out), where b should begin
// (in), the blend's length and way of mixing (see mixes.js), or null if the clips
// are too short. A blend needs music on both sides of the cut, so songs used from
// end to end are trimmed just enough to overlap, and the cut goes on a bar line of
// both. songA and songB are { span, bars }: the part of each media with any music
// in it, and how full its bars are (song-shape.js). `wanted` is the way to mix, or
// nothing to choose the one that suits the songs.
function planBlend(a, b, songA, songB, wanted) {
  const bpmA = beatOf(a).bpm;
  const bpmB = beatOf(b).bpm * countBeatsBy(bpmA, beatOf(b).bpm);
  const mix = wanted || suitedMix(bpmA, bpmB);
  if (mix === 'echo') return planEcho(a, b, songA, songB);
  const most = Math.min(clipLen(a), clipLen(b)) / 2;
  const lengths = BLEND_BEATS.map((n) => (n * 120) / (bpmA + bpmB)).filter((s) => s <= LONGEST_NEW_BLEND);
  const len = lengths.find((s) => s <= most) ?? lengths.at(-1);
  if (len > most * 2) return null;
  const half = blendBeats(0.5, len, bpmA, bpmB);
  const afterOut = ((blendBeats(1, len, bpmA, bpmB) - half) * 60) / bpmA;
  const beforeIn = (half * 60) / bpmB;
  // Over the first song's quiet ending, if it has one and it is all still there.
  const lastOut = Math.min(a.out, songA.span[1] - afterOut);
  const quiet = a.out >= songA.span[1] - 0.5 ? windsDownAt(songA.bars) : null;
  const out = barBefore(beatOf(a), Math.min(lastOut, (quiet ?? Infinity) + beforeIn) + BAR_SLACK);
  // The second song gets going just as the blend ends.
  const going = b.in <= songB.span[0] + 0.5 ? getsGoingAt(songB.bars) : null;
  const first = Math.max(b.in, songB.span[0] + beforeIn, (going ?? 0) - len / 2);
  // b starts a little later still, so that bars line up and not only beats.
  const beatsA = ((out - beatOf(a).first) * bpmA) / 60 + blendBeats(1, len, bpmA, bpmB) - half;
  const beatsB = (t) => ((t + len / 2 - beatOf(b).first) * bpmB) / 60;
  const wait = (((beatsA - beatsB(first)) % 4) + 4) % 4;
  const start = first + (wait > 3.98 ? 0 : (wait * 60) / bpmB);
  if (out - a.in < len / 2 || b.out - start < len / 2) return null;
  return { out, in: start, len, mix, at: 50 };
}

const BAR_SLACK = 0.02; // seconds a bar line may be past where it should be

// Each song is stretched by half the difference where they are equally loud. A few
// percent goes unnoticed, and a sweep hides more; past that it sounds wrong however
// it is mixed.
function suitedMix(bpmA, bpmB) {
  const apart = Math.max(bpmA, bpmB) / Math.min(bpmA, bpmB);
  if (apart > 1.3) return 'echo';
  return apart > 1.12 ? 'filter' : 'bass';
}

// The first song stops on a bar line and echoes for a bar or two; the second
// starts there on a bar line of its own, or where it gets going.
function planEcho(a, b, songA, songB) {
  const out = barBefore(beatOf(a), Math.min(a.out, songA.span[1]) + BAR_SLACK);
  const going = b.in <= songB.span[0] + 0.5 ? getsGoingAt(songB.bars) : null;
  const from = Math.max(b.in, songB.span[0], going ?? 0);
  const bar = barSeconds(beatOf(b));
  const start = Math.max(0, barBefore(beatOf(b), from + bar - BAR_SLACK));
  const len = Math.min(ECHO_BEATS * (60 / beatOf(a).bpm), b.out - start);
  if (out - a.in < 1 || len < 1) return null;
  return { out, in: start, len, mix: 'echo', at: 0 };
}

// The part of a sound that isn't silence or its last fading moments, in
// seconds, from its waveform.
function musicSpan(peaks, perSecond) {
  const loud = peaks.reduce((most, p) => Math.max(most, p), 0) * 0.1;
  const first = peaks.findIndex((p) => p >= loud);
  const last = peaks.findLastIndex((p) => p >= loud);
  return [Math.max(0, first) / perSecond, (last + 1) / perSecond];
}
