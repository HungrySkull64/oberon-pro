'use strict';
// What the loudness meter shows (src/app/sound/levels.js).
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const names = ['levelDb', 'meterHeight', 'newLevel', 'moveLevel', 'newWord', 'moveWord'];
const t = load('sound/levels.js', names);
const FRAME = 1 / 60;

function wordAfter(w, db, seconds, playing = true) {
  for (let at = 0; at < seconds; at += FRAME) t.moveWord(w, db, FRAME, playing);
  return w.word;
}

test('full volume is the top and silence the bottom', () => {
  assert.strictEqual(t.meterHeight(t.levelDb(1)).toFixed(6), '1.000000');
  assert.strictEqual(t.meterHeight(t.levelDb(0)), 0);
  assert.strictEqual(t.meterHeight(t.levelDb(4)), 1);
});

test('a bar jumps up and falls slowly, and its line rests at the peak', () => {
  const l = t.newLevel();
  t.moveLevel(l, -6, FRAME);
  assert.deepStrictEqual([l.bar, l.line], [-6, -6]);
  for (let i = 0; i < 60; i++) t.moveLevel(l, -54, FRAME);
  assert.ok(Math.abs(l.bar - -30) < 0.01, `fell to ${l.bar}`);
  assert.strictEqual(l.line, -6);
  for (let i = 0; i < 300; i++) t.moveLevel(l, -54, FRAME);
  assert.deepStrictEqual([l.bar, l.line], [-54, -54]);
});

test('the light goes on when a side was too loud, and stays on', () => {
  const l = t.newLevel();
  t.moveLevel(l, 0, FRAME);
  assert.strictEqual(l.over, false, 'right at full is still fine');
  t.moveLevel(l, 0.5, FRAME);
  for (let i = 0; i < 600; i++) t.moveLevel(l, -54, FRAME);
  assert.strictEqual(l.over, true);
});

test('one word says how loud it has been', () => {
  const w = t.newWord();
  assert.strictEqual(wordAfter(w, -10, 0.1), 'Good');
  assert.strictEqual(wordAfter(w, -40, 1), 'Good', 'a breath between words is not quiet');
  assert.strictEqual(wordAfter(w, -30, 7), 'Quiet');
  assert.strictEqual(wordAfter(w, 0, 0.1), 'Good', 'right at full is still fine');
  assert.strictEqual(wordAfter(w, 2, FRAME / 2), 'Too loud');
  assert.strictEqual(wordAfter(w, -10, 2), 'Too loud', 'stays long enough to be read');
  assert.strictEqual(wordAfter(w, -10, 2), 'Good');
  assert.strictEqual(wordAfter(w, -54, 0.1, false), '', 'nothing once it stops');
});
