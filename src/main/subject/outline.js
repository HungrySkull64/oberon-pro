'use strict';
// Sums on outlines. The model's are SIDE x SIDE numbers over the whole picture, above 0
// inside the subject; the window's (src/app/subject/reel.js) go from 0 to 15.

const SIDE = 256;
const STEPS = 1.25; // the window's steps to one of the model's
const EDGE = 7.5;
const WHOLE = 1; // which of the model's outlines is around the whole thing
const WHOLE_ENOUGH = 0.6; // how good it must look, next to the best one
const WHOLE_STEADY = 0.8;

const toLevels = (outline) => Uint8Array.from(outline, (v) => Math.max(0, Math.min(15, Math.round(v * STEPS + EDGE))));
const fromLevels = (levels) => Float32Array.from(levels, (v) => (v - EDGE) / STEPS);

// One outline around several things.
function joined(outlines) {
  const all = Float32Array.from(outlines[0]);
  for (const o of outlines.slice(1)) for (let i = 0; i < all.length; i++) if (o[i] > all[i]) all[i] = o[i];
  return all;
}

// How sure an outline is of its edge: the share it keeps when asked more strictly, by `off`.
function steadiness(outline, off) {
  let [strict, loose] = [0, 0];
  for (const v of outline) {
    if (v > off) strict++;
    if (v > -off) loose++;
  }
  return loose ? strict / loose : 1;
}

// Which of the model's four outlines to use. The first is for several clicks; the others
// are what one click can mean: the whole thing, a part of it, and a smaller part.
function bestOutline(outlines, good, clicks) {
  const one = (i) => outlines.subarray(i * SIDE * SIDE, (i + 1) * SIDE * SIDE);
  if (clicks > 1 && steadiness(one(0), 0.05) >= 0.98) return { i: 0, outline: one(0) };
  let best = [1, 2, 3].reduce((a, b) => (good[b] > good[a] ? b : a));
  // A person, rather than their shirt, unless the whole looks doubtful.
  const whole = good[WHOLE] > good[best] * WHOLE_ENOUGH && steadiness(one(WHOLE), 0.5) >= WHOLE_STEADY;
  if (whole) best = WHOLE;
  return { i: best, outline: one(best) };
}

// The same when the mouse asked for a size, 0 the largest to 2 the smallest, or for a
// piece `within` an outline (in levels) rather than nearly all of it, if it has any.
const PIECE_MOST = 0.7; // of what it is taken from
const PIECE_GOOD = 0.5; // how good a piece must look, next to the best outline there
function pieceOutline(outlines, good, { size = null, within = null }) {
  const sizes = [1, 2, 3].map((i) => {
    const outline = outlines.subarray(i * SIDE * SIDE, (i + 1) * SIDE * SIDE);
    return { i, outline, cells: outline.reduce((n, v) => n + (v > 0), 0) };
  });
  sizes.sort((a, b) => b.cells - a.cells);
  if (size !== null) return sizes[size];
  const whole = within.reduce((n, level) => n + (level > EDGE), 0);
  const best = (list) => list.reduce((a, b) => (good[b.i] > good[a.i] ? b : a));
  const any = best(sizes);
  const enough = good[any.i] * PIECE_GOOD;
  const pieces = sizes.filter(({ i, cells }) => cells && cells < whole * PIECE_MOST && good[i] >= enough);
  return pieces.length ? best(pieces) : any;
}

module.exports = { SIDE, toLevels, fromLevels, joined, bestOutline, pieceOutline };
