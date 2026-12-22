'use strict';
// Packed outlines (src/app/subject/reel.js).
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('node:zlib');
const { load } = require('./window-script');

const names = ['OUTLINE_SIDE', 'REEL_PART', 'isReel', 'reelEnd', 'reelPartOf', 'reelFrame', 'readPart', 'reelWith'];
const { OUTLINE_SIDE, REEL_PART, isReel, reelEnd, reelPartOf, reelFrame, readPart, reelWith } = load(
  'subject/reel.js',
  names,
);

const tools = {
  id: 'r',
  squeeze: (bytes) => zlib.deflateRawSync(bytes).toString('base64'),
  unsqueeze: (text) => new Uint8Array(zlib.inflateRawSync(Buffer.from(text, 'base64'))),
};
const about = { rate: [30, 1], shape: [16, 9], picked: [30] };
// An outline told apart by its number.
const outline = (n) => new Uint8Array(OUTLINE_SIDE ** 2).map((_, i) => (i < n * 100 ? 15 : i % 7));
const outlines = (from, to) => new Map(Array.from({ length: to - from }, (_, i) => [from + i, outline(from + i)]));
const at = (reel, frame) => readPart(reel, reelPartOf(frame), tools.unsqueeze).get(frame);
const same = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

test('outlines come back as they were, over several parts', () => {
  const reel = reelWith(null, outlines(30, 70), about, tools);
  assert.ok(isReel(reel));
  assert.deepStrictEqual([reel.first, reelEnd(reel), Object.keys(reel.parts).length], [30, 70, 3]);
  for (const f of [30, REEL_PART, 63, 69]) assert.ok(same(at(reel, f), outline(f)), `frame ${f}`);
  assert.strictEqual(at(reel, 29), undefined);
  assert.strictEqual(at(reel, 70), undefined);
});

test('new outlines join a reel without changing it', () => {
  const reel = reelWith(null, outlines(30, 40), about, tools);
  const longer = reelWith(reel, new Map([...outlines(40, 45), [40, outline(3)]]), about, tools);
  assert.deepStrictEqual([longer.first, longer.count, reel.count], [30, 15, 10]);
  assert.ok(same(at(longer, 40), outline(3)));
  assert.ok(same(at(longer, 35), outline(35)));
  const back = reelWith(longer, outlines(25, 30), about, tools);
  assert.deepStrictEqual([back.first, back.count], [25, 20]);
  assert.ok(same(at(back, 44), outline(44)));
});

test('beyond its ends a reel holds the nearest frame', () => {
  const reel = { first: 30, count: 10, rate: [30, 1] };
  assert.deepStrictEqual(
    [0, 1, 1.1, 9].map((t) => reelFrame(reel, t)),
    [30, 30, 33, 39],
  );
});

test('a damaged reel is refused, and a damaged part is empty', () => {
  const reel = reelWith(null, outlines(0, 2), about, tools);
  assert.ok(![null, {}, { ...reel, parts: { 0: 5 } }, { ...reel, rate: [0, 1] }].some(isReel));
  assert.strictEqual(readPart(reel, 0, () => new Uint8Array(3)).size, 0);
});
