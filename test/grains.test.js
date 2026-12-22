'use strict';
// Sound while the playhead is dragged: the grains must join without gaps or bumps.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const { GRAIN, HOP, REACH, cutGrain, addPiece } = load('playback/grains.js', [
  'GRAIN',
  'HOP',
  'REACH',
  'cutGrain',
  'addPiece',
]);

// A 220 Hz tone, `frames` long, from sample `start` on.
function tone(start, frames) {
  const s = new Float32Array(2 * frames);
  for (let i = 0; i < frames; i++) s[2 * i] = s[2 * i + 1] = Math.sin((2 * Math.PI * 220 * (start + i)) / 48000);
  return s;
}

// Joins grains taken `step` samples apart, and gives the loudest sample of each
// 10 ms in the middle.
function drag(step, count = 12) {
  const out = new Float32Array(2 * (HOP * count + GRAIN));
  let before = null;
  for (let n = 0; n < count; n++) {
    const grain = cutGrain(tone(100000 + n * step - REACH, GRAIN + 2 * REACH), before);
    before = grain.after;
    addPiece(out, 0, grain.samples, n * HOP, GRAIN);
  }
  const peaks = [];
  for (let i = 2 * GRAIN; i < 2 * HOP * (count - 1); i += 960) {
    peaks.push(out.subarray(i, i + 960).reduce((most, x) => Math.max(most, Math.abs(x)), 0));
  }
  return peaks;
}

test('a drag at any speed, either way or barely moving, keeps a tone steady', () => {
  for (const step of [HOP, HOP / 2, 1600, 137, 7 * HOP + 31, -HOP, -431]) {
    for (const peak of drag(step)) assert.ok(peak > 0.93 && peak < 1.03, `${step} samples apart: ${peak}`);
  }
});

test('a piece is added only where it overlaps', () => {
  const out = new Float32Array(8);
  addPiece(out, 10, new Float32Array([1, 1, 2, 2, 3, 3]), 12, 3);
  assert.deepStrictEqual([...out], [0, 0, 0, 0, 1, 1, 2, 2]);
  addPiece(out, 10, new Float32Array([5, 5, 7, 7]), 9, 2);
  assert.deepStrictEqual([...out], [7, 7, 0, 0, 1, 1, 2, 2]);
  addPiece(out, 10, new Float32Array([9, 9]), 40, 1);
  assert.deepStrictEqual([...out], [7, 7, 0, 0, 1, 1, 2, 2]);
});
