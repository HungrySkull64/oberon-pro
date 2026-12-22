'use strict';
// Checks volume changes to part of a sound, and finding its pauses.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const level = { key: 'level', type: 'number', v: 0, min: -60, max: 15 };
const t = load(
  ['fx/params.js', 'fx/clip-effects.js', 'fx/keys.js', 'sound/volume-line.js'],
  ['volumeAt', 'louderPart', 'silentPart', 'fadedPart', 'loudestIn', 'findPauses'],
  {
    EFFECT_BY_TYPE: new Map([['volume', { type: 'volume', kind: 'audio', params: [level] }]]),
    effectParam: () => level,
    dbGain: (db) => Math.pow(10, db / 20),
  },
);
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.05, `${why}: ${a}, not ${b}`);

test('a part gets louder and the rest stays', () => {
  let fx = t.louderPart([], 2, 4, 6);
  assert.strictEqual(fx.length, 1);
  for (const [at, db] of [
    [0, 0],
    [1.99, 0],
    [2, 6],
    [3, 6],
    [4, 6],
    [4.01, 0],
    [9, 0],
  ])
    near(t.volumeAt(fx, at), db, `at ${at}`);
  fx = t.louderPart(fx, 3, 5, -10);
  for (const [at, db] of [
    [2.5, 6],
    [3.5, -4],
    [4.5, -10],
    [5.1, 0],
  ])
    near(t.volumeAt(fx, at), db, `then at ${at}`);
});

test('silence and fades', () => {
  const quiet = t.silentPart(t.louderPart([], 0, 10, 3), 4, 5);
  near(t.volumeAt(quiet, 4.5), -60, 'silent');
  near(t.volumeAt(quiet, 3), 3, 'before');
  near(t.volumeAt(quiet, 6), 3, 'after');
  const out = t.fadedPart([], 2, 4, 'out');
  near(t.volumeAt(out, 2), 0, 'starts full');
  near(t.volumeAt(out, 4), -60, 'ends silent');
  near(t.volumeAt(out, 4.1), 0, 'and is back after');
  assert.ok(t.volumeAt(out, 3) < -2 && t.volumeAt(out, 3) > -5);
  const into = t.fadedPart([], 2, 4, 'in');
  near(t.volumeAt(into, 2), -60, 'starts silent');
  near(t.volumeAt(into, 4), 0, 'ends full');
});

test('a volume effect that is off counts for nothing and is used again', () => {
  const off = [{ id: 5, type: 'volume', on: false, params: { level: -20 } }];
  const fx = t.louderPart(off, 1, 2, 6);
  assert.strictEqual(fx.length, 1);
  near(t.volumeAt(fx, 1.5), 6, 'inside');
  near(t.volumeAt(fx, 5), 0, 'outside');
});

test('finds the loudest point and the pauses', () => {
  const peaks = [
    ...Array(100).fill(0.5),
    ...Array(100).fill(0.001),
    ...Array(50).fill(0.4),
    ...Array(30).fill(0),
    ...Array(20).fill(0.5),
  ];
  near(t.loudestIn(peaks, 100, 0, 3), 0.5, 'loudest');
  near(t.loudestIn(peaks, 100, 2, 2.4, t.louderPart([], 1, 3, 6)), 0.8, 'with the volume line');
  const pauses = t.findPauses(peaks, 100, 0, 3);
  assert.strictEqual(pauses.length, 1, 'short gaps are left alone');
  near(pauses[0][0], 1.12, 'from');
  near(pauses[0][1], 1.88, 'to');
  near(t.findPauses(peaks, 100, 0, 2)[0][1], 2, 'nothing is left of one at the end');
});
