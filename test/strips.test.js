'use strict';
// Which small pictures are made for scrubbing, and in what order.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const { canStrip, stripRate, stripPlace, planStrips, planOverview, overviewKey, firstPace, nextPace } = load(
  'playback/strip-plan.js',
  ['canStrip', 'stripRate', 'stripPlace', 'planStrips', 'planOverview', 'overviewKey', 'firstPace', 'nextPace'],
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
  for (let p; (p = planStrips(wants, held, 100).next); held.set(p.key, MB)) order.push(p.part);
  assert.deepStrictEqual(order, [2, 1, 3]);
});

test('when memory is full, the farthest makes room, but never for something farther', () => {
  const m = media('a');
  const wants = (at) => [{ m, from: 0, to: 25, at }];
  const held = new Map([0, 1].map((part) => [`a|${part}`, MB]));
  assert.strictEqual(planStrips(wants(1), held, 2).next, null);
  const { next, drop } = planStrips(wants(24), held, 2);
  assert.strictEqual(next.part, 4);
  assert.deepStrictEqual(plain(drop), ['a|0']);
});

test('clips no longer used make room first', () => {
  const held = new Map([
    ['gone|0', MB],
    ['a|0', MB],
  ]);
  const { next, drop } = planStrips([{ m: media('a'), from: 0, to: 10, at: 0 }], held, 2);
  assert.strictEqual(next.part, 1);
  assert.deepStrictEqual(plain(drop), ['gone|0']);
});

test('a long clip gets an overview, around the playhead first, then a rough one everywhere', () => {
  const m = { ...media('film'), length: 3600 };
  const held = new Map();
  const batch = (at) => {
    const next = planOverview([{ m, from: 0, to: 3600, at }], held);
    for (const n of next.at) held.set(overviewKey(m, n), null);
    return plain(next.at);
  };
  // One every 4 seconds: 900 in all.
  assert.deepStrictEqual(batch(2002), [500, 501, 0, 512]);
  assert.deepStrictEqual(batch(2002), [256, 768, 128, 384]);
  assert.deepStrictEqual(batch(40), [9, 10, 11, 640]);
  assert.strictEqual(planOverview([{ m, from: 0, to: 3600, at: 40 }], held).run, 1);
  assert.strictEqual(planOverview([{ m: { ...media('short'), length: 5 }, from: 0, to: 5, at: 0 }], held), null);
});

test('once there is a rough overview, runs fill it in from the playhead outwards', () => {
  const m = { ...media('film'), length: 3600 };
  const held = new Map();
  for (let n = 0; n < 900; n += 32) held.set(overviewKey(m, n), null);
  for (const n of [499, 500, 501]) held.set(overviewKey(m, n), null);
  const plan = (run) => plain(planOverview([{ m, from: 0, to: 3600, at: 2002 }], held, () => ({ run })));
  assert.deepStrictEqual({ ...plan(8), m: null }, { m: null, at: [496, 504, 488, 512], run: 8 });
  // A file for which runs don't pay off: one by one, the gaps halved each round.
  assert.deepStrictEqual({ ...plan(1), m: null }, { m: null, at: [16, 48, 80, 112], run: 1 });
});

test('runs get longer as long as they are quicker than single pictures', () => {
  const single = nextPace(firstPace(), 1, 4, 300);
  assert.deepStrictEqual(plain(single), { run: 4, single: 75 });
  assert.strictEqual(nextPace(single, 4, 16, 400).run, 8);
  assert.strictEqual(nextPace({ ...single, run: 32 }, 32, 128, 1000).run, 32);
  assert.strictEqual(nextPace(single, 4, 16, 2500).run, 1);
});
