'use strict';
// Where a followed subject is, frame by frame (src/app/subject/path.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const { steadyPlace } = load('subject/path.js', ['steadyPlace']);

const at = (x, y = 0.5, size = 0.2) => ({ x, y, size, box: [x - 0.1, y - 0.1, x + 0.1, y + 0.1] });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('evening out takes away trembling, but not a steady move', () => {
  const moving = Array.from({ length: 21 }, (_, i) => at(0.1 + i * 0.02));
  for (const i of [0, 3, 10, 20]) near(steadyPlace(moving, i, 5).x, moving[i].x);
  const trembling = Array.from({ length: 21 }, (_, i) => at(i % 2 ? 0.52 : 0.48));
  assert.ok(Math.abs(steadyPlace(trembling, 10, 6).x - 0.5) < 0.002);
  assert.deepStrictEqual(plain(steadyPlace(moving, 4, 0)), plain(moving[4]));
});
