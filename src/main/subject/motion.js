'use strict';
// How far something moved from one picture to another, by looking for the same light and
// dark. Only sums here (test/subject-between.test.js).
const { SIDE } = require('./outline');

const LIGHT = SIDE * 2; // the side of the grey pictures compared: two pixels to an outline's cell
const SAMPLES = 1500; // places compared, at most
const REACH = 8; // how far beside the guess to look, in pixels
const PULL = 0.15; // a place this much per pixel further from the guess must fit better

// A picture (red, green and blue, `size` x `size`) as LIGHT x LIGHT greys.
function lightOf(picture, size) {
  const step = size / LIGHT;
  const out = new Float32Array(LIGHT * LIGHT);
  for (let y = 0; y < LIGHT; y++)
    for (let x = 0; x < LIGHT; x++) {
      let sum = 0;
      for (const [u, v] of [
        [0, 0],
        [1, 1],
      ]) {
        const i = 3 * ((y * step + v) * size + x * step + u);
        sum += picture[i] + 2 * picture[i + 1] + picture[i + 2];
      }
      out[y * LIGHT + x] = sum / 8;
    }
  return out;
}

// Places inside an outline and just around it, as [x, y, x, y...] in a grey picture.
function placesIn(outline) {
  const inside = [];
  for (let i = 0; i < outline.length; i++) {
    const near = outline[i] > 0 || outline[i - 1] > 0 || outline[i + 1] > 0;
    if (near || outline[i - SIDE] > 0 || outline[i + SIDE] > 0) inside.push(i);
  }
  const every = Math.max(1, inside.length / SAMPLES);
  const places = [];
  for (let k = 0; k < inside.length; k += every) {
    const i = inside[Math.floor(k)];
    places.push((i % SIDE) * 2, Math.floor(i / SIDE) * 2);
  }
  return places;
}

// The grey between pixels, or null beside the picture.
function greyAt(light, x, y) {
  const [left, up] = [Math.floor(x), Math.floor(y)];
  if (left < 0 || up < 0 || left >= LIGHT - 1 || up >= LIGHT - 1) return null;
  const [p, q, i] = [x - left, y - up, up * LIGHT + left];
  const above = light[i] * (1 - p) + light[i + 1] * p;
  return above * (1 - q) + (light[i + LIGHT] * (1 - p) + light[i + LIGHT + 1] * p) * q;
}

function difference(from, to, places, dx, dy) {
  let [sum, n] = [0, 0];
  for (let i = 0; i < places.length; i += 2) {
    const grey = greyAt(to, places[i] + dx, places[i + 1] + dy);
    if (grey === null) continue;
    sum += Math.abs(grey - from[places[i + 1] * LIGHT + places[i]]);
    n++;
  }
  return n ? sum / n : Infinity;
}

// How far what is in the outline moved from one grey picture to the other, in cells,
// near `guess`.
function shiftOf(outline, from, to, guess) {
  const places = placesIn(outline);
  const [gx, gy] = guess.map((v) => v * 2);
  const cost = (x, y) => difference(from, to, places, x, y) + PULL * Math.hypot(x - gx, y - gy);
  let best = [cost(gx, gy), gx, gy];
  const lookAround = (reach, step) => {
    const [, cx, cy] = best;
    for (let y = -reach; y <= reach; y += step)
      for (let x = -reach; x <= reach; x += step) {
        const c = cost(cx + x, cy + y);
        if (c < best[0]) best = [c, cx + x, cy + y];
      }
  };
  lookAround(REACH, 2);
  lookAround(1, 1);
  lookAround(0.5, 0.5);
  return [best[1] / 2, best[2] / 2];
}

module.exports = { LIGHT, lightOf, shiftOf };
