'use strict';
// What clicks on a subject mean, and which frames it is followed through
// (src/app/subject/picks.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const p = load('subject/picks.js', [
  'isInside',
  'thingAt',
  'thingInBox',
  'withoutPlace',
  'outlineWithout',
  'outlineAround',
  'framesShown',
  'waysToFollow',
  'waysToGoOn',
  'framesToFollow',
]);
// Outlines of 4 x 4, whose first columns are inside.
const columns = (n) => new Uint8Array(16).map((_, i) => (i % 4 < n ? 15 : 0));

test('a box can be dragged from any corner', () => {
  const box = plain(p.thingInBox([0.8, 0.1], [0.2, 0.6]));
  assert.deepStrictEqual(box, {
    points: [
      [0.2, 0.1, 2],
      [0.8, 0.6, 3],
    ],
  });
});

test('taking away changes only the thing that is there', () => {
  const things = [p.thingAt([0.1, 0.1]), p.thingAt([0.9, 0.9])];
  const left = p.withoutPlace(things, [columns(1), columns(0)], [0.2, 0.5]);
  assert.deepStrictEqual(plain(left[0].points), [
    [0.1, 0.1, 1],
    [0.2, 0.5, 0],
  ]);
  assert.strictEqual(left[1], things[1]);
});

test('one outline can be taken out of another, down to nothing', () => {
  const left = p.outlineWithout(columns(3), columns(1));
  assert.deepStrictEqual([p.isInside(left, [0.1, 0.5]), p.isInside(left, [0.6, 0.5])], [false, true]);
  assert.strictEqual(p.outlineWithout(columns(2), columns(3)), null);
  assert.ok(p.isInside(p.outlineAround([columns(1), columns(3)]), [0.6, 0.5]));
  assert.strictEqual(p.outlineAround([]), null);
});

test('a clip shows whole frames, within its video', () => {
  assert.deepStrictEqual(plain(p.framesShown(1, 2, 30, 10)), [30, 60]);
  assert.deepStrictEqual(plain(p.framesShown(1.01, 1.99, 30, 10)), [30, 60]);
  assert.deepStrictEqual(plain(p.framesShown(0, 10.02, 30, 10)), [0, 300]);
});

test('the first pick is followed both ways', () => {
  assert.deepStrictEqual(plain(p.waysToFollow(40, [30, 60], [40])), [
    { frame: 40, end: 60 },
    { frame: 40, end: 30 },
  ]);
  assert.deepStrictEqual(plain(p.waysToFollow(30, [30, 60], [30])), [{ frame: 30, end: 60 }]);
  assert.deepStrictEqual(plain(p.waysToFollow(0, [0, 1], [0])), []);
  assert.strictEqual(p.framesToFollow(p.waysToFollow(40, [30, 60], [40])), 29);
});

test('a correction goes on from there, away from the first pick, to the next one', () => {
  assert.deepStrictEqual(plain(p.waysToFollow(50, [30, 60], [40, 50])), [{ frame: 50, end: 60 }]);
  assert.deepStrictEqual(plain(p.waysToFollow(45, [30, 60], [40, 50, 45])), [{ frame: 45, end: 50 }]);
  assert.deepStrictEqual(plain(p.waysToFollow(35, [30, 60], [40, 50, 35])), [{ frame: 35, end: 30 }]);
  assert.deepStrictEqual(plain(p.waysToFollow(40, [30, 60], [40, 50])), [
    { frame: 40, end: 50 },
    { frame: 40, end: 30 },
  ]);
});

test('a clip made longer is followed on from where the outlines end', () => {
  const reel = { first: 30, count: 10 };
  assert.deepStrictEqual(plain(p.waysToGoOn(reel, [30, 40])), []);
  assert.deepStrictEqual(plain(p.waysToGoOn(reel, [20, 50])), [
    { frame: 39, end: 50 },
    { frame: 30, end: 20 },
  ]);
});
