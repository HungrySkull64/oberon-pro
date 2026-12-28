'use strict';
// Packed outlines (src/app/subject/reel.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const names = [
  'OUTLINE_SIDE',
  'REEL_PART',
  'isReel',
  'reelEnd',
  'reelPartOf',
  'reelPlace',
  'readPart',
  'reelWith',
  'reelPath',
];
const { OUTLINE_SIDE, REEL_PART, isReel, reelEnd, reelPartOf, reelPlace, readPart, reelWith, reelPath } = load(
  ['subject/reel.js', 'subject/path.js'],
  names,
);

const about = { id: 'r', rate: [30, 1], shape: [16, 9], picked: [30] };
// An outline told apart by its number.
const outline = (n) => new Uint8Array(OUTLINE_SIDE ** 2).map((_, i) => (i < n * 100 ? 15 : i % 7));
const outlines = (from, to) => new Map(Array.from({ length: to - from }, (_, i) => [from + i, outline(from + i)]));
const at = (reel, frame) => readPart(reel, reelPartOf(frame)).get(frame);
const same = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

test('outlines come back as they were, over several parts', () => {
  const reel = reelWith(null, outlines(30, 70), about);
  assert.ok(isReel(reel));
  assert.deepStrictEqual([reel.first, reelEnd(reel), Object.keys(reel.parts).length], [30, 70, 3]);
  for (const f of [30, REEL_PART, 63, 69]) assert.ok(same(at(reel, f), outline(f)), `frame ${f}`);
  assert.strictEqual(at(reel, 29), undefined);
  assert.strictEqual(at(reel, 70), undefined);
});

test('new outlines join a reel without changing it', () => {
  const reel = reelWith(null, outlines(30, 40), about);
  const longer = reelWith(reel, new Map([...outlines(40, 45), [40, outline(3)]]), about);
  assert.deepStrictEqual([longer.first, longer.count, reel.count], [30, 15, 10]);
  assert.ok(same(at(longer, 40), outline(3)));
  assert.ok(same(at(longer, 35), outline(35)));
  const back = reelWith(longer, outlines(25, 30), about);
  assert.deepStrictEqual([back.first, back.count], [25, 20]);
  assert.ok(same(at(back, 44), outline(44)));
});

test('beyond its ends a reel holds the nearest frame', () => {
  const reel = { first: 30, count: 10, rate: [30, 1] };
  assert.deepStrictEqual(
    [0, 1, 1.1, 9].map((t) => Math.round(reelPlace(reel, t) * 1e6) / 1e6),
    [30, 30, 33, 39],
  );
});

test('a damaged reel is refused, and a damaged part is empty', () => {
  const reel = reelWith(null, outlines(0, 2), about);
  assert.ok(![null, {}, { ...reel, parts: { 0: 5 } }, { ...reel, rate: [0, 1] }].some(isReel));
  assert.ok(!isReel({ ...reel, count: 1e12 }), 'more frames than it has parts for');
  assert.strictEqual(readPart({ ...reel, parts: { 0: 'eJw=' } }, 0).size, 0);
  assert.strictEqual(readPart({ ...reel, parts: {} }, 0).size, 0);
});

test('the path has a place for each frame of the reel', () => {
  // A square of 64 cells that goes right by one cell a frame.
  const square = (n) =>
    new Uint8Array(OUTLINE_SIDE ** 2).map((_, i) => (i % 256 >= n && i % 256 < n + 64 && i < 64 * 256 ? 15 : 0));
  const reel = reelWith(null, new Map(Array.from({ length: 40 }, (_, i) => [20 + i, square(i)])), about);
  const path = reelPath(reel);
  assert.strictEqual(path.length, 40);
  assert.deepStrictEqual(plain(path[8]), { x: 40 / 256, y: 0.125, size: 0.25, box: [8 / 256, 0, 72 / 256, 0.25] });
  assert.strictEqual(path[39].x, 71 / 256);
  assert.strictEqual(reelPath(reelWith(null, new Map([[0, new Uint8Array(OUTLINE_SIDE ** 2)]]), about)).length, 0);
});
