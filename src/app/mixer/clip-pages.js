'use strict';
// What the engine's mixer has to know to mix one clip, a page of its sound at a time: where it
// is read, its effects, its transitions. No page elements here (test/mixer.test.js).

const MIX_PAGE = 11520; // sample frames (0.24 s) in a page: PAGE in engine/core/src/mix/mod.rs
const FADE_STEP = 256; // sample frames that share one volume, as in the engine's pages.rs

// ---------- Its effects ----------

// The time that effects which move by themselves go by. At another speed or backwards
// they still move as set, and carry on where such a clip is cut.
function rollingTime(c, t, parts) {
  if (!playsOtherwise(c)) return soundTime(c, t, parts);
  const first = c.ramp ? rampTime(c.ramp, firstOf(c)) : firstOf(c) / speedOf(c);
  return wayOf(c) * first + t - c.start;
}

// A page of effects that starts at t in the media, or at timeline time t for a track.
const effectPage = (effects, t, keyTime) => ({
  steps: engineSteps(effects, MIX_PAGE, t, keyTime),
  delay: soundDelay(effects),
});

// ---------- Its transitions ----------

// How loud the clip is where it is cut bare, sample by sample: that takes the click out (softCut).
function softCuts(c, t) {
  const near = Math.ceil(CUT_SOFTNESS * AUDIO_RATE);
  return [c.start, clipEnd(c)].flatMap((edge) => {
    const at = Math.round((edge - t) * AUDIO_RATE);
    const first = Math.max(0, at - near);
    const count = Math.max(0, Math.min(MIX_PAGE, at + near) - first);
    const gains = Array.from({ length: count }, (_, i) => softCut(c, t + (first + i) / AUDIO_RATE));
    return gains.some((g) => g !== 1) ? [{ first, gains }] : [];
  });
}

function fades(c, t) {
  const gains = Float64Array.from({ length: MIX_PAGE / FADE_STEP }, (_, i) =>
    transitionMix(c, t + (i * FADE_STEP) / AUDIO_RATE),
  );
  return gains.some((g) => g !== 1) ? gains : undefined;
}

// ---------- All of it ----------

// Page `number` of voice v (plan.js).
function clipPage(v, number) {
  const { c } = v;
  const t = v.from + (number * MIX_PAGE) / AUDIO_RATE;
  const parts = bentParts(c);
  return {
    ...{ stream: v.stream, number },
    effects: effectPage(clipEffects(c, 'audio'), rollingTime(c, t, parts), (s) => soundTime(c, t + s, parts)),
    goals: v.bend ? goalsFrom(v, t) : [],
    cuts: softCuts(c, t),
    ...blendWork(c, t, MIX_PAGE),
    fades: fades(c, t),
  };
}

// ---------- Where it is read ----------

// Where in the media's sound clip c is at t, in seconds; backwards, from the media's end.
const readPlace = (c, t, parts) => (c.back ? mediaLength(c.m) - soundTime(c, t, parts) : soundTime(c, t, parts));

// The media's sample frames where the pieces of a page belong, and the one after them.
const goalsFrom = ({ c, parts }, t) =>
  Array.from({ length: MIX_PAGE / STRETCH_PIECE + 1 }, (_, i) =>
    Math.round(readPlace(c, t + (i * STRETCH_PIECE) / AUDIO_RATE, parts) * AUDIO_RATE),
  );

// How reading clip c starts, to be heard from timeline time `from` on: { start } in the media,
// and if it is stretched `parts` and `bend`: the sample frame read first and the one heard first.
function clipReading(c, from) {
  if (!isStretched(c)) return { start: mediaTime(c, from) };
  const parts = bentParts(c);
  const start = Math.max(0, readPlace(c, from, parts) - (2 * STRETCH_REACH) / AUDIO_RATE);
  const bend = { first: Math.round(start * AUDIO_RATE), next: Math.round(readPlace(c, from, parts) * AUDIO_RATE) };
  return { start, parts, bend };
}

// How many sample frames of its media, from the first one read, a page takes.
function framesTaken(v, { number, goals }) {
  if (!v.bend) return (number + 1) * MIX_PAGE;
  const reach = STRETCH_REACH + STRETCH_PIECE;
  // A piece may carry on from the one before, wherever that was.
  const ends = goals.slice(0, -1).map((goal, i) => Math.max(goal + reach, (goals[i - 1] ?? goal) + 2 * reach));
  return Math.max(v.bend.next + STRETCH_PIECE, ...ends) - v.bend.first;
}

// An echo of a song goes on after its own sound has run out.
const echoesOn = (c) => blendsOf(c).some((b) => b.mix === 'echo' && b.side === 'leaving');

// ---------- Backwards ----------

// Files can only be read forwards, so one that is heard from last to first is read in parts, the
// last one first, and the engine turns each round.
const BACK_PART = 144000; // sample frames in a part: 3 s
const BACK_LEAD = 4800; // read before each and thrown away: a decoder needs a moment to get going
const BACK_JOIN = 240; // parts overlap this much and are crossfaded, as some files can't be read from an exact place
const BACK_AHEAD = 3; // parts sent before they are heard

// The part that ends at the media's sample frame `to`: read from `first` on.
function backPart(to) {
  const from = Math.max(0, to - BACK_PART);
  const join = Math.min(BACK_JOIN, from);
  const first = Math.max(0, from - join - BACK_LEAD);
  return { first, lead: from - join - first, frames: to - from + join, join, isLast: from === 0, next: from };
}
