'use strict';
// The outlines of frames between two others, worked out from those instead of asking the
// model, which takes much longer. That is only right where the subject hardly changes its
// shape. Moving is fine: the pictures say where it went (motion.js). Only sums here
// (test/subject-between.test.js).
//
// Outlines are the model's: SIDE x SIDE numbers, above 0 inside the subject.
const { shiftOf } = require('./motion');
const { SIDE } = require('./outline');

const SURE = 6; // beyond this, how sure the model is says nothing about where the edge is
const CHANGE_MOST = 0.6; // how far the edge may shift, on average, in outline cells

// The middle of what is inside, or null if nothing is.
function middle(outline) {
  let [n, x, y] = [0, 0, 0];
  for (let i = 0; i < outline.length; i++) {
    if (outline[i] <= 0) continue;
    n++;
    x += i % SIDE;
    y += Math.floor(i / SIDE);
  }
  return n ? [x / n, y / n] : null;
}

// The outline moved right by dx and down by dy cells.
function moved(outline, dx, dy) {
  const inside = (v) => Math.max(0, Math.min(SIDE - 1, v));
  const at = (x, y) => Math.max(-SURE, Math.min(SURE, outline[inside(y) * SIDE + inside(x)]));
  const [left, up] = [Math.floor(-dx), Math.floor(-dy)];
  const [p, q] = [-dx - left, -dy - up];
  const out = new Float32Array(SIDE * SIDE);
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const [u, v] = [x + left, y + up];
      const above = at(u, v) * (1 - p) + at(u + 1, v) * p;
      const below = at(u, v + 1) * (1 - p) + at(u + 1, v + 1) * p;
      out[y * SIDE + x] = above * (1 - q) + below * q;
    }
  return out;
}

// How far apart the edges of two outlines are, on average, in cells.
function apart(a, b) {
  let [differ, edge] = [0, 0];
  for (let i = 0; i < a.length; i++) {
    const here = a[i] > 0;
    if (here !== b[i] > 0) differ++;
    if (i % SIDE < SIDE - 1 && here !== a[i + 1] > 0) edge++;
    if (i < a.length - SIDE && here !== a[i + SIDE] > 0) edge++;
  }
  return differ / Math.max(edge, 8);
}

// A thing as seen in one frame is { outline, light }, with the grey picture of motion.js.
// Gives (share, light) -> the outline in a frame that share of the way from a to b, or null
// if they differ too much to say.
function between(a, b) {
  const [from, to] = [middle(a.outline), middle(b.outline)];
  if (!from && !to) return () => a.outline;
  if (!from || !to) return () => null;
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  return (share, light) => {
    const ahead = shiftOf(a.outline, a.light, light, [dx * share, dy * share]);
    const back = shiftOf(b.outline, b.light, light, [dx * (share - 1), dy * (share - 1)]);
    const [x, y] = [moved(a.outline, ...ahead), moved(b.outline, ...back)];
    return apart(x, y) > CHANGE_MOST ? null : x.map((v, i) => v * (1 - share) + y[i] * share);
  };
}

module.exports = { apart, between };
