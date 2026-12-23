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
  'pieceAt',
  'turnedSize',
  'withoutPiece',
  'withPainted',
  'boundsOf',
  'paintStroke',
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

test('the wheel goes from what is likeliest to smaller and back up to the largest', () => {
  assert.deepStrictEqual([p.turnedSize(undefined, 1), p.turnedSize(1, 1), p.turnedSize(2, 1)], [1, 2, 2]);
  assert.deepStrictEqual([p.turnedSize(1, -1), p.turnedSize(undefined, -1)], [0, 0]);
  assert.deepStrictEqual(plain(p.thingAt([0.1, 0.2], 2)), { points: [[0.1, 0.2, 1]], size: 2 });
  assert.strictEqual(p.pieceAt([0.1, 0.2], undefined, 'it').within, 'it');
  assert.ok(!('within' in p.pieceAt([0.1, 0.2], 1, 'it')));
});

test('taking a piece away changes only the things it touches', () => {
  const things = [p.thingAt([0.1, 0.1]), p.thingAt([0.9, 0.9]), p.thingAt([0.2, 0.2])];
  const last = columns(4).map((level, i) => (i % 4 === 3 ? level : 0));
  const left = p.withoutPiece({ things, outlines: [columns(3), last, columns(1)] }, columns(1));
  assert.strictEqual(left.things.length, 2, 'the third is gone altogether');
  assert.ok(left.things[0].loose && !left.things[0].points.length);
  assert.strictEqual(left.things[1], things[1]);
  assert.deepStrictEqual(
    [p.isInside(left.outlines[0], [0.1, 0.5]), p.isInside(left.outlines[0], [0.6, 0.5])],
    [false, true],
  );
});

test('painting adds to the thing it covers, or makes a new one', () => {
  const picked = { things: [p.thingAt([0.1, 0.1])], outlines: [columns(2)] };
  const more = p.withPainted(picked, columns(3));
  assert.strictEqual(more.things.length, 1);
  assert.ok(p.isInside(more.outlines[0], [0.6, 0.5]));
  const apart = columns(4).map((level, i) => (i % 4 === 3 ? level : 0));
  const two = p.withPainted(picked, apart);
  assert.deepStrictEqual([two.things.length, two.things[0]], [2, picked.things[0]]);
});

test('a stroke is as wide on the picture both ways', () => {
  const outline = new Uint8Array(64 * 64);
  p.paintStroke(outline, [0.25, 0.5], [0.75, 0.5], 0.1, 2);
  const [left, top, right, bottom] = p.boundsOf(outline);
  assert.ok(Math.abs(left - 0.15) < 0.03 && Math.abs(right - 0.85) < 0.03);
  assert.ok(Math.abs(top - 0.3) < 0.03 && Math.abs(bottom - 0.7) < 0.03, 'the picture is half as high as wide');
  assert.strictEqual(p.boundsOf(new Uint8Array(16)), null);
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
