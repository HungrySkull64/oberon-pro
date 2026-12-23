'use strict';
// Dropping crumbs from an outline and filling its pinholes (src/main/subject/tidy.js).
const test = require('node:test');
const assert = require('node:assert');
const { SIDE } = require('../src/main/subject/outline');
const { tidy } = require('../src/main/subject/tidy');

// An outline of boxes [x, y, width, height, level], the later ones over the earlier.
function outlineOf(...boxes) {
  const outline = new Float32Array(SIDE * SIDE).fill(-4);
  for (const [x0, y0, w, h, level] of boxes)
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) outline[y * SIDE + x] = level;
  return outline;
}
const at = (outline, x, y) => outline[y * SIDE + x] > 0;
const subject = [50, 50, 80, 100, 4];

test('a crumb of background goes, and a pinhole is filled', () => {
  const out = tidy(outlineOf(subject, [200, 60, 5, 5, 1], [80, 80, 4, 4, -1]));
  assert.ok(!at(out, 202, 62));
  assert.ok(at(out, 81, 81));
  assert.ok(at(out, 60, 60) && !at(out, 10, 10));
});

test('a hand past a post and the gap under an arm stay', () => {
  const out = tidy(outlineOf(subject, [140, 60, 10, 10, 3], [80, 80, 12, 12, -3]));
  assert.ok(at(out, 145, 65));
  assert.ok(!at(out, 85, 85));
});

test('something small by itself stays', () => {
  assert.ok(at(tidy(outlineOf([20, 20, 3, 3, 2])), 21, 21));
});

test('what was clicked stays as it was clicked', () => {
  const messy = outlineOf(subject, [200, 60, 5, 5, 1], [80, 80, 4, 4, -1]);
  const out = tidy(messy, [
    [202 / SIDE, 62 / SIDE, 1],
    [81 / SIDE, 81 / SIDE, 0],
  ]);
  assert.deepStrictEqual(out, messy);
});
