'use strict';
// Which small pictures are made for scrubbing, and in what order.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const { canStrip, stripRate, stripPlace, planStrips } = load(
  'playback/strip-plan.js',
  ['canStrip', 'stripRate', 'stripPlace', 'planStrips'],
  { mediaLength: (m) => m.length },
);

const media = (path, fpsNum = 30, fpsDen = 1, codec = 'h264') => ({
  path,
  kind: 'video',
  length: 25,
  info: { video: { fpsNum, fpsDen, codec } },
});
const MB = { bytes: 1 };

test('every frame up to 30 a second, then every second one', () => {
  const rate = (...fps) => plain(stripRate(media('a', ...fps)));
  assert.deepStrictEqual(rate(24000, 1001), { fpsNum: 24000, fpsDen: 1001 });
  assert.deepStrictEqual(rate(30, 1), { fpsNum: 30, fpsDen: 1 });
  assert.deepStrictEqual(rate(60000, 1001), { fpsNum: 60000, fpsDen: 2002 });
  assert.deepStrictEqual(rate(50, 1), { fpsNum: 50, fpsDen: 2 });
});

test('a time belongs to the picture showing then', () => {
  const m = media('a');
  assert.deepStrictEqual(plain(stripPlace(m, 0)), { part: 0, index: 0 });
  assert.deepStrictEqual(plain(stripPlace(m, 149 / 30 + 0.01)), { part: 0, index: 149 });
  assert.deepStrictEqual(plain(stripPlace(m, 5)), { part: 1, index: 0 });
});

test('pictures, see-through video and missing files have none', () => {
  assert.ok(canStrip(media('a')));
  assert.ok(!canStrip(media('a', 30, 1, 'prores')));
  assert.ok(!canStrip({ ...media('a'), missing: true }));
  assert.ok(!canStrip({ ...media('a'), kind: 'image' }));
  assert.ok(!canStrip({ path: 'song', kind: 'audio', info: { audio: {} } }));
});

test('parts nearest the playhead come first, and only those in use', () => {
  const wants = [{ m: media('a'), from: 6, to: 20, at: 12 }];
  const held = new Map();
  const order = [];
  for (let p; (p = planStrips(wants, held, 100).next); held.set(p.key, MB)) order.push(p.make.first / 150);
  assert.deepStrictEqual(order, [2, 1, 3]);
});

test('when memory is full, the farthest makes room, but never for something farther', () => {
  const m = media('a');
  const wants = (at) => [{ m, from: 0, to: 25, at }];
  const held = new Map([0, 1].map((part) => [`a|${part}`, MB]));
  assert.strictEqual(planStrips(wants(1), held, 2).next, null);
  const { next, drop } = planStrips(wants(24), held, 2);
  assert.strictEqual(next.make.first / 150, 4);
  assert.deepStrictEqual(plain(drop), ['a|0']);
});

test('clips no longer used make room first', () => {
  const held = new Map([
    ['gone|0', MB],
    ['a|0', MB],
  ]);
  const { next, drop } = planStrips([{ m: media('a'), from: 0, to: 10, at: 0 }], held, 2);
  assert.strictEqual(next.make.first / 150, 1);
  assert.deepStrictEqual(plain(drop), ['gone|0']);
});

test('a long clip gets an overview after the parts near the playhead, in ever finer rounds', () => {
  const m = { ...media('film'), length: 3600 };
  const held = new Map();
  const made = [];
  for (let i = 0; i < 9; i++) {
    const { next } = planStrips([{ m, from: 0, to: 3600, at: 2 }], held, 100);
    held.set(next.key, MB);
    made.push([next.make.rough ? 'overview' : 'near', (next.make.first * next.make.fpsDen) / next.make.fpsNum]);
  }
  assert.deepStrictEqual(made, [
    ['near', 0],
    ['near', 5],
    ['near', 10],
    ['overview', 0],
    ['overview', 256 * 12],
    ['overview', 128 * 12],
    ['overview', 64 * 12],
    ['overview', 192 * 12],
    ['overview', 32 * 12],
  ]);
});
