'use strict';
// How words pop and bounce as they are said (src/app/shapes/word-moves.js).
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const { wordMove } = load(['shapes/word-moves.js'], ['wordMove']);
const text = (sayMove, say = 'light') => ({ size: 100, say, sayMove });
const through = (p, w = 200) => Array.from({ length: 60 }, (_, i) => wordMove(p, w, i / 100));

test('a word is still before it is said, after its move, and without one', () => {
  for (const move of ['pop', 'bounce']) {
    assert.strictEqual(wordMove(text(move), 200, -0.1), null);
    assert.strictEqual(wordMove(text(move), 200, 0.5), null);
  }
  for (const none of ['none', undefined]) assert.ok(through(text(none)).every((m) => m === null));
});

test('a word that pops grows and shrinks back smoothly, a long one less', () => {
  const sizes = (p, w) => through(p, w).map((m) => m?.scale ?? 1);
  const all = sizes(text('pop'));
  assert.ok(Math.abs(Math.max(...all) - 1.2) < 0.01);
  assert.strictEqual(all[0], 1);
  all.slice(1).forEach((s, i) => assert.ok(Math.abs(s - all[i]) < 0.05, `a jump at ${i}`));
  assert.ok(Math.max(...sizes(text('pop'), 800)) <= 1.05);
  assert.strictEqual(sizes(text('pop', 'come'))[0], 0.6, 'one that appears starts small');
});

test('a word that bounces lands twice, and never goes below its line', () => {
  const ups = (p) => through(p).map((m) => m?.up ?? 0);
  const all = ups(text('bounce'));
  assert.ok(all.every((up) => up >= 0));
  assert.strictEqual(Math.round(Math.max(...all)), 32);
  assert.ok(all[30] < 1 && all[38] > 5, 'down, and up once more');
  assert.strictEqual(Math.round(ups(text('bounce', 'come'))[0]), 32, 'one that appears falls in');
});
