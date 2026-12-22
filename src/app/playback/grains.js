'use strict';
// Sound for a playhead that moves at any speed: short overlapping pieces
// ("grains") taken from wherever it is, at their normal pitch. No page elements here.
const GRAIN = 3840; // sample frames in one: 80 ms
const HOP = GRAIN / 2; // from one to the next; each fades in while the last fades out
const REACH = 480; // how far (10 ms) a grain may shift so its waves line up with the last

const bothSides = (s, i) => s[2 * i] + s[2 * i + 1];

// How far into `around` (a grain with REACH extra on both sides) the grain should
// start, so its waves carry on from `before`: what would have followed the last
// grain. Without one, in the middle.
function bestStart(around, before) {
  if (!before) return REACH;
  let best = REACH;
  let most = 0;
  for (let at = 0; at <= 2 * REACH; at += 8) {
    let match = 0;
    let power = 1e-9;
    for (let i = 0; i < HOP; i += 8) {
      const a = bothSides(around, at + i);
      match += a * bothSides(before, i);
      power += a * a;
    }
    const score = match / Math.sqrt(power);
    if (score > most) [best, most] = [at, score];
  }
  return best;
}

// Cuts a grain out of `around`: { samples, after }, faded in and out, and what
// would follow it halfway, for lining up the next.
function cutGrain(around, before) {
  const from = 2 * bestStart(around, before);
  const samples = around.slice(from, from + 2 * GRAIN);
  const after = samples.slice(2 * HOP);
  for (let i = 0; i < GRAIN; i++) {
    const g = Math.sin((Math.PI * (i + 0.5)) / GRAIN) ** 2;
    samples[2 * i] *= g;
    samples[2 * i + 1] *= g;
  }
  return { samples, after };
}

// Adds `frames` of a piece of sound that starts at pieceStart to `out`, which starts
// at outStart (all in samples). Where they don't overlap nothing changes.
function addPiece(out, outStart, piece, pieceStart, frames) {
  const from = Math.max(outStart, pieceStart);
  const to = Math.min(outStart + out.length / 2, pieceStart + frames);
  for (let i = 2 * (from - outStart), j = 2 * (from - pieceStart); i < 2 * (to - outStart); i++, j++)
    out[i] += piece[j];
}
