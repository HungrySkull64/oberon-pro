'use strict';
// Where a subject is in every frame it was followed through, worked out from its outlines
// by the engine (engine/core/src/outlines/path.rs), for what goes along with it. No page elements here (test/subject-path.test.js).
//
// A path is a list with a place for each frame of the reel, from reel.first on:
// { x, y, size, box }, all 0 to 1 over the video's picture. x, y is the middle of what the
// outline covers, which is steadier than the middle of the box around it when an arm goes
// up. `size` is the side of a square that covers as much, and `box` [left, top, right,
// bottom].

const PLACE_NUMBERS = 7; // for each frame, as the engine tells them

// The path of the numbers the engine worked out. Empty if the subject was never seen.
const pathFrom = (told) =>
  Array.from({ length: told.length / PLACE_NUMBERS }, (_, i) => {
    const [x, y, size, ...box] = told.subarray(i * PLACE_NUMBERS, (i + 1) * PLACE_NUMBERS);
    return { x, y, size, box };
  });

// The place at frame i of a path, evened out over up to `reach` frames on both sides. Near
// the ends it is fewer, but as many on each side, so that it isn't pulled inwards.
function steadyPlace(path, i, reach) {
  const most = Math.min(Math.round(reach), i, path.length - 1 - i);
  const sum = { x: 0, y: 0, size: 0, box: [0, 0, 0, 0] };
  let weights = 0;
  for (let by = -most; by <= most; by++) {
    const weight = most + 1 - Math.abs(by);
    const place = path[i + by];
    weights += weight;
    for (const key of ['x', 'y', 'size']) sum[key] += place[key] * weight;
    for (let k = 0; k < 4; k++) sum.box[k] += place.box[k] * weight;
  }
  const { x, y, size, box } = sum;
  return { x: x / weights, y: y / weights, size: size / weights, box: box.map((v) => v / weights) };
}

// The same for a place `i` in the path that may lie between two frames.
function placeBetween(path, i, reach) {
  const frame = Math.floor(i + 1e-6);
  const on = i - frame;
  const here = steadyPlace(path, frame, reach);
  if (on < 1e-3 || frame + 1 >= path.length) return here;
  const next = steadyPlace(path, frame + 1, reach);
  const mix = (a, b) => a + (b - a) * on;
  return {
    ...{ x: mix(here.x, next.x), y: mix(here.y, next.y), size: mix(here.size, next.size) },
    box: here.box.map((v, k) => mix(v, next.box[k])),
  };
}
