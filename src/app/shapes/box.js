'use strict';
// Sums for the frame around a text or shape on the picture: moving, resizing and
// turning it (test/shapes.test.js). No page elements here. A box is { x, y, w, h, turn }
// in project pixels from the middle of its picture, with its middle at x, y.

const SMALLEST = 4; // project pixels a side can be dragged down to
const TURN_PULL = 3; // degrees from upright or sideways
const TURN_STEP = 15; // degrees, with Shift

// v turned by `deg` degrees.
function turned([x, y], deg) {
  const a = (deg * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

// Is a place inside the box?
function inBox(box, [x, y]) {
  const [dx, dy] = turned([x - box.x, y - box.y], -box.turn);
  return Math.abs(dx) <= box.w / 2 && Math.abs(dy) <= box.h / 2;
}

// The box moved by [dx, dy]. Closer than `pull` to the middle of the picture, it
// catches on it.
function movedBox(box, [dx, dy], pull) {
  const near = (v) => (Math.abs(v) < pull ? 0 : v);
  return { ...box, x: near(box.x + dx), y: near(box.y + dy) };
}

// The box with one handle dragged by [dx, dy], the side across from it staying put.
// handle: [-1 | 0 | 1, -1 | 0 | 1], which edges it is on. `even` keeps the box's shape.
function resizedBox(box, [hx, hy], move, even) {
  const [dx, dy] = turned(move, -box.turn);
  let w = Math.max(SMALLEST, box.w + dx * hx);
  let h = Math.max(SMALLEST, box.h + dy * hy);
  if (even && hx && hy) {
    const k = Math.max(w / box.w, h / box.h);
    [w, h] = [box.w * k, box.h * k];
  }
  const [mx, my] = turned([(hx * (w - box.w)) / 2, (hy * (h - box.h)) / 2], box.turn);
  return { ...box, x: box.x + mx, y: box.y + my, w, h };
}

// How far a box is turned when its turning handle, above it, is at `place`.
// `steps`: only by whole steps.
function turnToward(box, [x, y], steps) {
  let deg = (Math.atan2(y - box.y, x - box.x) * 180) / Math.PI + 90;
  if (deg > 180) deg -= 360;
  if (steps) return Math.round(deg / TURN_STEP) * TURN_STEP;
  const straight = Math.round(deg / 90) * 90;
  return Math.abs(deg - straight) < TURN_PULL ? straight : deg;
}
