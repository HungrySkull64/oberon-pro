'use strict';
// Loudness as broadcasters measure it (src/app/mixer/loudness.js), against the test
// signals of EBU Tech 3341.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const RATE = 48000;
const w = load(
  ['fx/sound.js', 'mixer/loudness.js'],
  [
    'newLoudness',
    'hearLoudness',
    'wholeLoudness',
    'loudnessRange',
    'newPeak',
    'hearPeak',
    'loudnessAdvice',
    'LOUD_GOALS',
  ],
  { AUDIO_RATE: RATE },
);

// A 1 kHz tone on both sides, as [dB of its peaks, seconds] one after another.
function powersOf(...parts) {
  const ears = w.newLoudness();
  const powers = [];
  let n = 0;
  for (const [db, seconds] of parts) {
    const s = new Float32Array(2 * seconds * RATE);
    for (let i = 0; i < s.length; i += 2, n++)
      s[i] = s[i + 1] = 10 ** (db / 20) * Math.sin((2 * Math.PI * 1000 * n) / RATE);
    for (let i = 0; i < s.length; i += 12346) w.hearLoudness(ears, s.subarray(i, i + 12346), (p) => powers.push(p));
  }
  return powers;
}
const near = (a, b, off = 0.1) => assert.ok(Math.abs(a - b) <= off, `${a} is not ${b}`);

test('a steady tone, and pauses that do not count', () => {
  near(w.wholeLoudness(powersOf([-23, 20])), -23);
  near(w.wholeLoudness(powersOf([-33, 20])), -33);
  near(w.wholeLoudness(powersOf([-36, 10], [-23, 60], [-36, 10])), -23);
  near(w.wholeLoudness(powersOf([-72, 10], [-36, 10], [-23, 60], [-36, 10], [-72, 10])), -23);
  assert.strictEqual(w.wholeLoudness(powersOf([-200, 5])), -Infinity);
  assert.strictEqual(w.wholeLoudness([]), -Infinity);
});

test('how far quiet and loud are apart', () => {
  near(w.loudnessRange(powersOf([-20, 20], [-30, 20])), 10, 1);
  near(w.loudnessRange(powersOf([-20, 20], [-15, 20])), 5, 1);
  assert.strictEqual(w.loudnessRange([]), 0);
});

test('the true peak finds what lies between the samples', () => {
  const st = w.newPeak();
  const s = new Float32Array(9600);
  // A quarter of the rate, caught 45° off its tops: the samples only reach 0.707.
  for (let i = 0; i < s.length; i += 2) s[i] = 0.5 * Math.sin((Math.PI * i) / 4 + Math.PI / 4);
  for (let i = 0; i < s.length; i += 1000) w.hearPeak(st, s.subarray(i, i + 1000));
  near(20 * Math.log10(st.most), 20 * Math.log10(0.5), 0.3);
});

test('the advice is what is most wrong', () => {
  const goal = w.LOUD_GOALS.online;
  const say = (whole, peak) => w.loudnessAdvice({ whole, peak }, goal);
  assert.match(say(-14.4, -2), /Just right/);
  assert.match(say(-20, -3), /6\.0 dB quieter/);
  assert.match(say(-9, -1.5), /5\.0 dB louder/);
  assert.match(say(-14, 0.5), /crackle/);
  assert.match(say(-Infinity, -Infinity), /nothing to hear/);
});
