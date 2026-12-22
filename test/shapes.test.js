'use strict';
// Text and shapes: their outlines, lines, frames, and what cuts what (src/app/shapes/).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const w = load(
  ['shapes/made.js', 'shapes/outline.js', 'shapes/text-lines.js', 'shapes/stacks.js', 'shapes/box.js'],
  [
    ...['SHAPE_CORNERS', 'shapePoints', 'cornerRadii', 'wrapText', 'layOutText', 'stacksOf', 'MADE_MEDIA'],
    ...['inBox', 'movedBox', 'resizedBox', 'turnToward', 'clipName'],
  ],
  {
    EFFECT_BY_TYPE: new Map([
      ['shape', { kind: 'layer' }],
      ['text', { kind: 'layer' }],
      ['blur', { kind: 'video' }],
    ]),
    SHAPE_KINDS: [['star', 'Star']],
    paramsAt: (e) => e.params,
    mediaTime: (c, t) => t,
  },
);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('every shape fills exactly the box it is given', () => {
  for (const shape of Object.keys(w.SHAPE_CORNERS)) {
    const at = w.shapePoints({ shape, sides: 5, points: 7, depth: 40 }, 300, 120);
    for (const [i, size] of [300, 120].entries()) {
      near(Math.min(...at.map((p) => p[i])), -size / 2);
      near(Math.max(...at.map((p) => p[i])), size / 2);
    }
  }
});

test('a box with fully round corners has half circles for ends', () => {
  const box = w.shapePoints({ shape: 'box' }, 400, 100);
  for (const r of w.cornerRadii(box, 100)) near(r, 50);
  for (const r of w.cornerRadii(box, 0)) near(r, 0);
});

test('text wraps at spaces, keeps typed lines, and never drops a word', () => {
  const measure = (s) => s.length;
  const wrap = (s, wide) => plain(w.wrapText(s, wide, measure));
  assert.deepStrictEqual(wrap('one two three', 7), ['one two', 'three']);
  assert.deepStrictEqual(wrap('one\n\ntwo', 7), ['one', '', 'two']);
  assert.deepStrictEqual(wrap('unbreakable a', 4), ['unbreakable', 'a']);
  assert.deepStrictEqual(wrap('', 4), ['']);
});

test('lines of text sit evenly around the middle', () => {
  const p = { words: 'a b', caps: 'upper', wide: 1, size: 100, leading: 120, align: 'left' };
  const { lines, w: wide, h } = w.layOutText(p, (s) => s.length);
  assert.deepStrictEqual(plain(lines), [
    { text: 'A', x: -0.5, y: -60 },
    { text: 'B', x: -0.5, y: 60 },
  ]);
  assert.deepStrictEqual([wide, h], [1, 240]);
});

const video = (track, transitions = []) => ({ clip: { track, m: { kind: 'video' }, effects: [] }, t: 0, transitions });
const shape = (track, use, transitions = []) => ({
  clip: { track, m: w.MADE_MEDIA, effects: [{ type: 'shape', params: { use, shape: 'star' } }] },
  t: 0,
  transitions,
});
const shapeOf = (stacks) =>
  stacks.map((s) => [s.layers.length, ...s.cutters.map((c) => `${c.use} ${c.layers.length}`)]);

test('a shape cuts only the clip right below it', () => {
  const stacks = w.stacksOf([video('V1'), video('V2'), shape('V3', 'keep'), shape('V4', 'hole'), shape('V5', 'show')]);
  assert.deepStrictEqual(plain(shapeOf(stacks)), [[1], [1, 'keep 1', 'hole 1'], [1]]);
});

test('a shape with nothing below it to cut is not drawn', () => {
  assert.strictEqual(w.stacksOf([shape('V2', 'keep')]).length, 0);
});

test('clips changing over into one another are cut as one, and so do the shapes cutting them', () => {
  const [out, into] = [[{ alone: false, arriving: false }], [{ alone: false, arriving: true }]];
  const layers = [video('V1', out), video('V1', into), shape('V2', 'keep', out), shape('V2', 'keep', into)];
  assert.deepStrictEqual(plain(shapeOf(w.stacksOf(layers))), [[2, 'keep 2']]);
});

const box = { x: 100, y: 50, w: 200, h: 100, turn: 0 };

test('dragging a handle leaves the side across from it where it was', () => {
  const wider = w.resizedBox(box, [1, 0], [60, 99], true);
  assert.deepStrictEqual(plain(wider), { x: 130, y: 50, w: 260, h: 100, turn: 0 });
  const upright = w.resizedBox({ ...box, turn: 90 }, [1, 0], [0, 40]); // its right side points down
  near(upright.w, 240);
  near(upright.x, 100);
  near(upright.y, 70);
});

test('a corner keeps the proportions unless told not to, and nothing turns inside out', () => {
  const even = w.resizedBox(box, [1, 1], [200, 0], true);
  assert.deepStrictEqual([even.w, even.h], [400, 200]);
  const free = w.resizedBox(box, [1, 1], [200, 0], false);
  assert.deepStrictEqual([free.w, free.h], [400, 100]);
  assert.ok(w.resizedBox(box, [1, 0], [-900, 0]).w > 0);
});

test('a moved box catches on the middle, and turning catches on straight', () => {
  assert.deepStrictEqual([w.movedBox(box, [-95, 0], 10).x, w.movedBox(box, [-95, 0], 0).x], [0, 5]);
  near(w.turnToward(box, [101, -50]), 0);
  near(w.turnToward(box, [200, 50]), 90);
  near(w.turnToward(box, [150, -50], true), 30);
});

test('a place is inside a turned box, or not', () => {
  assert.ok(w.inBox(box, [190, 50]));
  assert.ok(!w.inBox({ ...box, turn: 90 }, [190, 50]));
});

test('clips are called by their file, their words or their shape', () => {
  assert.strictEqual(w.clipName({ m: { kind: 'video', name: 'a.mp4' } }), 'a.mp4');
  const text = (words) => ({ m: w.MADE_MEDIA, effects: [{ type: 'blur' }, { type: 'text', params: { words } }] });
  assert.strictEqual(w.clipName(text('Big\nnews')), 'Big news');
  assert.strictEqual(w.clipName(text(' ')), 'Text');
  assert.strictEqual(w.clipName(shape('V1', 'show').clip), 'Star');
});
