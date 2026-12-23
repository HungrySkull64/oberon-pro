'use strict';
// Where a followed subject is, frame by frame (src/app/subject/path.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const { placeOf, filledPath, steadyPlace } = load(
  ['subject/picks.js', 'subject/path.js'],
  ['placeOf', 'filledPath', 'steadyPlace'],
);

// An outline of 16 x 16 with a box in it.
const outline = (left, top, right, bottom) =>
  new Uint8Array(256).map((_, i) => {
    const [x, y] = [i % 16, Math.floor(i / 16)];
    return x >= left && x < right && y >= top && y < bottom ? 15 : 3;
  });
const at = (x, y = 0.5, size = 0.2) => ({ x, y, size, box: [x - 0.1, y - 0.1, x + 0.1, y + 0.1] });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('a place is the middle, size and box of what is inside', () => {
  assert.deepStrictEqual(plain(placeOf(outline(4, 0, 8, 4))), {
    x: 0.375,
    y: 0.125,
    size: 0.25,
    box: [0.25, 0, 0.5, 0.25],
  });
  assert.strictEqual(placeOf(outline(0, 0, 2, 2)), null, 'crumbs');
  assert.strictEqual(placeOf(outline(0, 0, 0, 0)), null);
});

test('the middle hardly moves when an arm goes up, though the box does', () => {
  const body = outline(4, 6, 12, 16);
  const waving = body.map((v, i) => (i % 16 === 12 && i < 128 ? 15 : v));
  const [a, b] = [placeOf(body), placeOf(waving)];
  assert.ok(a.y - b.y < 0.05 && a.box[1] - b.box[1] > 0.3);
});

test('hidden frames are filled in on the way, and held at the ends', () => {
  const path = filledPath([null, at(0.2), null, null, null, at(0.6), null]);
  [0.2, 0.2, 0.3, 0.4, 0.5, 0.6, 0.6].forEach((x, i) => near(path[i].x, x));
  near(path[3].box[0], 0.3);
  assert.strictEqual(filledPath([null, null]).length, 0);
});

test('evening out takes away trembling, but not a steady move', () => {
  const moving = Array.from({ length: 21 }, (_, i) => at(0.1 + i * 0.02));
  for (const i of [0, 3, 10, 20]) near(steadyPlace(moving, i, 5).x, moving[i].x);
  const trembling = Array.from({ length: 21 }, (_, i) => at(i % 2 ? 0.52 : 0.48));
  assert.ok(Math.abs(steadyPlace(trembling, 10, 6).x - 0.5) < 0.002);
  assert.deepStrictEqual(plain(steadyPlace(moving, 4, 0)), plain(moving[4]));
});
