'use strict';
// Finds who or what a picture is about, when nobody said. The model is asked what is at places
// spread over the picture, and the answers are judged the way an eye would: something whole,
// neither tiny nor the background, near the middle, sharp and full of detail, and moving if
// anything does.
const { SIDE } = require('./outline');
const { LIGHT } = require('./motion');
const { tidy } = require('./tidy');

const ACROSS = [0.14, 0.26, 0.38, 0.5, 0.62, 0.74, 0.86];
const DOWN = [0.25, 0.45, 0.65];
const PLACES = DOWN.flatMap((y) => ACROSS.map((x) => [x, y]));
const LEAST = 0.12; // a worse answer than this is no subject

const near = (v, middle, wide) => Math.exp(-(((v - middle) / wide) ** 2));

// Size and place of an outline: its share of the picture, its middle, width and height from
// 0 to 1, and how much of the picture's left, right and top border it lies along.
function shapeOf(outline) {
  let [n, x, y, top, bottom, west, east] = [0, 0, 0, SIDE, 0, SIDE, 0];
  const along = { left: 0, right: 0, top: 0 };
  for (let i = 0; i < outline.length; i++) {
    if (outline[i] <= 0) continue;
    const [u, v] = [i % SIDE, Math.floor(i / SIDE)];
    [n, x, y] = [n + 1, x + u, y + v];
    [top, bottom] = [Math.min(top, v), Math.max(bottom, v + 1)];
    [west, east] = [Math.min(west, u), Math.max(east, u + 1)];
    if (u === 0) along.left++;
    if (u === SIDE - 1) along.right++;
    if (v === 0) along.top++;
  }
  if (!n) return null;
  const [left, right, up] = [along.left, along.right, along.top].map((v) => v / SIDE);
  const [wide, tall] = [east - west, bottom - top].map((v) => v / SIDE);
  return { share: n / SIDE ** 2, x: x / n / SIDE, y: y / n / SIDE, wide, tall, left, right, up };
}

// How much more there is inside the outline than elsewhere, -1 to 1, of what `map` has for
// each cell; `least` is so little that it means nothing.
function moreInside(outline, map, least) {
  let [inside, n, all] = [0, 0, 0];
  for (let i = 0; i < outline.length; i++) {
    all += map[i];
    if (outline[i] > 0) [inside, n] = [inside + map[i], n + 1];
  }
  const [here, rest] = [inside / Math.max(1, n), (all - inside) / Math.max(1, outline.length - n)];
  return (here - rest) / (here + rest + least);
}

// How likely an outline is the subject, 0 to about 2. `good`: how good the model finds it.
// `cues` are { detail, moving }, SIDE x SIDE numbers each; there may be no `moving`.
function likeliness(outline, good, { detail, moving }) {
  const shape = shapeOf(outline);
  if (!shape) return 0;
  const { share, x, y, wide, tall, left, right, up } = shape;
  const size = Math.min(1, share / 0.12) * (share > 0.35 ? near(share, 0.35, 0.15) : 1);
  // What reaches from side to side is a wall, a floor or a table. People often end at the
  // bottom, so that side says nothing.
  const behind = near(left + right + up, 0, 0.5) * near(Math.max(0, wide - 0.75), 0, 0.12);
  const place = (0.45 + 0.55 * near(x, 0.5, 0.3)) * near(y, 0.55, 0.4);
  const post = Math.min(1, wide / tall / 0.15) ** 2; // a lamp post is thinner than a person
  const upright = 0.6 + 0.4 * Math.min(1, tall / 0.5);
  const sharp = 1 + 0.3 * moreInside(outline, detail, 2);
  const moves = moving ? 1 + 1.2 * Math.max(0, moreInside(outline, moving, 2)) : 1;
  return good * size * behind * post * place * upright * sharp * moves;
}

// What likeliness() goes by, from the grey pictures (motion.js) of the frame and, if there is
// one, of another a moment before.
const STILL = 8; // less change than this is only noise
function cuesOf(light, before) {
  const detail = new Float32Array(SIDE * SIDE);
  const moving = before && new Float32Array(SIDE * SIDE);
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const [i, at] = [2 * y * LIGHT + 2 * x, y * SIDE + x];
      detail[at] = Math.abs(light[i] - light[i + 1]) + Math.abs(light[i] - light[i + LIGHT]);
      if (before) moving[at] = Math.max(0, Math.abs(light[i] - before[i]) - STILL);
    }
  return { detail, moving };
}

// { thing, outline } for the likeliest subject, or null. `ask` puts one place to the model
// and gives { outlines, good } (finder.js).
async function guess(ask, cues) {
  let best = { score: LEAST, thing: null, outline: null };
  for (const place of PLACES) {
    const { outlines, good } = await ask(place);
    // The first is for several clicks; the others are the thing there and parts of it.
    for (const i of [1, 2, 3]) {
      const outline = outlines.subarray(i * SIDE * SIDE, (i + 1) * SIDE * SIDE);
      const score = likeliness(outline, good[i], cues);
      if (score > best.score) best = { score, outline: outline.slice(), thing: { points: [[...place, 1]] } };
    }
  }
  return best.thing && { thing: best.thing, outline: tidy(best.outline) };
}

module.exports = { cuesOf, guess, likeliness };
