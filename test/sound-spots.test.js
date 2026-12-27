'use strict';
// Spot Repair (src/app/fx/sound-spots.js): a box of time and pitch, and nothing else.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const { soundOf, tone, openWindow, hear } = require('./edit-sound');
const files = require('./effect-files');

const RATE = 48000;
const fx = load(
  [...files, 'project/settings.js'],
  ['withSoundEffects', 'applySoundEffects', 'makeEffect', 'withSpot', 'withoutSpots', 'spotsOf', 'readSpots'],
  { project: {} },
);

// Three seconds of steady tones: { hz: level }, each maybe only from..to.
function tones(list) {
  const s = new Float32Array(2 * 3 * RATE);
  for (let i = 0; i < s.length / 2; i++)
    for (const [hz, level, from = 0, to = 3] of list)
      if (i / RATE >= from && i / RATE < to) s[2 * i] = s[2 * i + 1] += level * Math.sin((2 * Math.PI * hz * i) / RATE);
  return s;
}
// How strong a tone is between two times, 1 being full.
function strength(s, hz, from, to) {
  let [re, im] = [0, 0];
  const [a, b] = [Math.round(from * RATE), Math.round(to * RATE)];
  for (let i = a; i < b; i++) {
    re += s[2 * i] * Math.cos((2 * Math.PI * hz * i) / RATE);
    im += s[2 * i] * Math.sin((2 * Math.PI * hz * i) / RATE);
  }
  return (2 * Math.hypot(re, im)) / (b - a);
}
const near = (a, b, by) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
const repaired = (s, spots, t = 0) => fx.withSoundEffects([fx.makeEffect('spots', { spots })], s, t);

test('only what is in the box gets quieter, and only then', () => {
  const s = tones([
    [500, 0.2],
    [2000, 0.2],
  ]);
  const out = repaired(s, [[1, 2, 1500, 2500, 20]]);
  near(strength(out, 2000, 1.1, 1.9), 0.02, 0.002);
  near(strength(out, 500, 1.1, 1.9), 0.2, 0.002);
  near(strength(out, 2000, 0.2, 0.9), 0.2, 0.002);
  near(strength(out, 2000, 2.1, 2.8), 0.2, 0.002);
});

test('a box stays on its place in the recording when the clip starts later', () => {
  const s = tones([[2000, 0.2]]);
  const out = repaired(s, [[11, 12, 1500, 2500, 60]], 10);
  assert.ok(strength(out, 2000, 1.1, 1.9) < 0.002);
  near(strength(out, 2000, 0.2, 0.9), 0.2, 0.002);
});

test('mending brings a beep down to the sound around it', () => {
  const around = Array.from({ length: 60 }, (_, i) => [1000 + 37 * i, 0.002]);
  const out = repaired(tones([...around, [2100.5, 0.3, 1, 2]]), [[0.95, 2.05, 1900, 2300, null]]);
  assert.ok(strength(out, 2100.5, 1.1, 1.9) < 0.006);
  near(strength(out, 1000, 1.1, 1.9), 0.002, 0.0005);
});

test('spots are added, replaced and put back without touching the old list', () => {
  const none = Object.freeze([Object.freeze(fx.makeEffect('volume'))]);
  const one = fx.withSpot(none, [1, 2, 100, 200, null]);
  assert.deepStrictEqual(plain(one.map((e) => e.type)), ['spots', 'volume']);
  const again = fx.withSpot(one, [1, 2, 100, 200, 6]);
  assert.deepStrictEqual(plain(fx.spotsOf(again)), [[1, 2, 100, 200, 6]]);
  assert.deepStrictEqual(plain(fx.spotsOf(one)), [[1, 2, 100, 200, null]]);
  const two = fx.withSpot(again, [3, 4, 100, 200, 6]);
  assert.strictEqual(fx.spotsOf(fx.withoutSpots(two, [3.5, 5, 150, 900])).length, 1);
  assert.deepStrictEqual(plain(fx.withoutSpots(again, [0, 9, 0, 9000]).map((e) => e.type)), ['volume']);
});

test('damaged spots in a project are left out', () => {
  assert.deepStrictEqual(plain(fx.readSpots('x')), []);
  assert.deepStrictEqual(plain(fx.readSpots([[2, 1, 0, 9], ['a', 2, 3, 4], 5, [1, 2, 3, 4]])), [[1, 2, 3, 4]]);
});

test('a box follows its recording when the clip plays at another speed or backwards', async () => {
  const w = openWindow();
  // Backwards from 6 on at double speed: heard from 0.5 to 1.
  const c = { id: 1, m: soundOf(6, tone(2000, 0.2)), track: 'A1', start: 0, in: 0, out: 6, tin: 0, tout: 0 };
  const effects = [w.makeEffect('spots', { spots: [[4, 5, 1500, 2500, 60]] })];
  w.tl.clips = [{ ...c, effects, speed: 2, back: true }];
  const out = await hear(w.mixedEdit(0), 3);
  assert.ok(strength(out, 2000, 0.6, 0.9) < 0.002);
  near(strength(out, 2000, 0.1, 0.4), 0.2, 0.002);
  near(strength(out, 2000, 1.1, 2.8), 0.2, 0.002);
});
