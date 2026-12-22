'use strict';
// Outlines worked out from those of frames around them (src/main/subject/between.js and
// motion.js), and reading frames ahead (frames.js).
const test = require('node:test');
const assert = require('node:assert');
const { apart, between } = require('../src/main/subject/between');
const { LIGHT, lightOf, shiftOf } = require('../src/main/subject/motion');
const { SIDE } = require('../src/main/subject/outline');
const { inGroups, readAhead } = require('../src/main/subject/frames');

// A disc of cells, as the model would outline it.
const disc = (cx, cy, r = 20) =>
  Float32Array.from({ length: SIDE * SIDE }, (_, i) => r - Math.hypot((i % SIDE) - cx, Math.floor(i / SIDE) - cy));
// The grey picture of a speckled disc over a plain wall.
const scene = (cx, cy) =>
  Float32Array.from({ length: LIGHT * LIGHT }, (_, i) => {
    const [x, y] = [(i % LIGHT) - cx * 2, Math.floor(i / LIGHT) - cy * 2];
    return Math.hypot(x, y) < 40 ? 150 + 60 * Math.sin(x / 5) * Math.cos(y / 4) : 60;
  });
const sight = (cx, cy, r) => ({ outline: disc(cx, cy, r), light: scene(cx, cy) });
const nothing = { outline: new Float32Array(SIDE * SIDE).fill(-9), light: scene(0, 0) };

test('a picture becomes a smaller grey one', () => {
  const size = LIGHT * 2;
  const light = lightOf(new Uint8Array(size * size * 3).fill(80), size);
  assert.strictEqual(light.length, LIGHT * LIGHT);
  assert.ok(light.every((v) => v === 80));
});

test('the pictures say how far something moved', () => {
  const [x, y] = shiftOf(disc(100, 100), scene(100, 100), scene(104, 97), [3, -2]);
  assert.ok(Math.abs(x - 4) <= 0.5 && Math.abs(y + 3) <= 0.5, `${x}, ${y}`);
});

test('a subject that jolts is outlined where it was, not halfway', () => {
  const way = between(sight(100, 100), sight(108, 100));
  const jolted = way(0.5, scene(104, 103));
  assert.ok(apart(jolted, disc(104, 103)) < 0.3);
  assert.ok(apart(jolted, disc(104, 100)) > 1);
});

test('the model is asked where the subject changes shape, comes or goes', () => {
  assert.strictEqual(between(sight(100, 100, 20), sight(100, 100, 30))(0.5, scene(100, 100)), null);
  assert.strictEqual(between(sight(100, 100), nothing)(0.5, scene(100, 100)), null);
  assert.strictEqual(between(nothing, nothing)(0.5, scene(100, 100)), nothing.outline);
});

test('frames are read ahead, in order, and in groups', async () => {
  let read = 0;
  let closed = false;
  async function* frames() {
    try {
      for (let i = 0; i < 6; i++) yield read++;
    } finally {
      closed = true;
    }
  }
  const groups = [];
  for await (const group of inGroups(readAhead(frames(), 2), 4)) {
    if (!groups.length) assert.strictEqual(read, 6);
    groups.push(group);
  }
  assert.deepStrictEqual(groups, [
    [0, 1, 2, 3],
    [4, 5],
  ]);
  closed = false;
  for await (const first of readAhead(frames(), 2)) if (first >= 0) break;
  assert.ok(closed, 'stopping early closes the video');
});

test('a video that can not be read is reported when its frame is due', async () => {
  async function* broken() {
    yield 1;
    throw new Error('damaged');
  }
  const got = [];
  await assert.rejects(async () => {
    for await (const frame of readAhead(broken(), 4)) got.push(frame);
  }, /damaged/);
  assert.deepStrictEqual(got, [1]);
});
