'use strict';
// The pictures of the pitch view (src/app/sound/pitch-tiles.js).
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');
const files = require('./effect-files');

const RATE = 48000;
const LENGTH = 3.5; // seconds
let opened = 0;
// A tone of 1000 Hz that starts at one second.
const makePlayer = () => {
  let at = 0;
  opened++;
  return {
    start: (t) => (at = Math.round(t * RATE)),
    readAudio() {
      const s = new Float32Array(2 * Math.min(4100, LENGTH * RATE - at));
      for (let i = 0; i < s.length; i += 2, at++)
        s[i] = s[i + 1] = at < RATE ? 0 : 0.5 * Math.sin((2 * Math.PI * 1000 * at) / RATE);
      return s;
    },
    ended: () => at >= LENGTH * RATE,
    stop: () => {},
  };
};
const p = load(
  [...files, 'project/settings.js', 'sound/stretch.js', 'sound/pitch-tiles.js'],
  ['heightOfPitch', 'pitchAtHeight', 'stepForZoom', 'brightRows', 'soundReader', 'columnPower', 'PITCH_COLORS'],
  { AUDIO_RATE: RATE, project: {}, makePlayer, pause: () => Promise.resolve() },
);

test('pitches go up evenly, an octave being as tall anywhere', () => {
  const octave = (hz) => p.heightOfPitch(2 * hz) - p.heightOfPitch(hz);
  assert.ok(Math.abs(octave(100) - octave(5000)) < 1e-9);
  assert.ok(Math.abs(p.pitchAtHeight(p.heightOfPitch(440)) - 440) < 1e-6);
});

test('every pixel has a column of its own, and long sounds skip', () => {
  assert.strictEqual(p.stepForZoom(4000), 128);
  for (const zoom of [0.05, 3, 50, 700]) assert.ok(p.stepForZoom(zoom) >= RATE / zoom);
  assert.ok(p.PITCH_COLORS.flat().every((v) => v >= 0 && v <= 255));
});

test('a tone is one bright row at its height, once it has started', async () => {
  const reader = p.soundReader({});
  const quiet = p.brightRows(await p.columnPower(reader, 0.5 * RATE, 512));
  assert.ok(Math.max(...quiet) === 0);
  const rows = p.brightRows(await p.columnPower(reader, 2 * RATE, 512));
  const brightest = rows.indexOf(Math.max(...rows));
  assert.ok(Math.abs(1 - (brightest + 0.5) / 256 - p.heightOfPitch(1000)) < 0.01);
  assert.ok(rows[brightest] > 200 && rows[10] < 20);
});

test('reading goes on with one player, and past the ends there is silence', async () => {
  opened = 0;
  const reader = p.soundReader({});
  assert.ok((await reader.read(-500, 1000)).every((v) => v === 0));
  const s = await reader.read(2 * RATE, 100);
  assert.ok(Math.abs(s[2 * 12] - 0.5) < 1e-6);
  const end = await reader.read(LENGTH * RATE - 50, 100);
  assert.ok(end.subarray(100).every((v) => v === 0) && end.subarray(0, 100).some((v) => v));
  assert.ok((await reader.read((LENGTH + 1) * RATE, 100)).every((v) => v === 0));
  assert.strictEqual(opened, 1);
  await reader.read(RATE, 100);
  assert.strictEqual(opened, 2);
});
