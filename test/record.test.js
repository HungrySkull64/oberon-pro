'use strict';
// Recording a voice: what is kept of it, where it goes (src/app/record/take.js),
// and its file (src/main/voice-file.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { load } = require('./window-script');
const { newVoiceFile, openVoiceFile } = require('../src/main/voice-file');

const RATE = 48000;
const nothing = () => {};
const page = () =>
  load(
    [...['tracks', 'timeline', 'links', 'edits'].map((f) => `timeline/${f}.js`), 'record/take.js'],
    ['tl', 'TRACKS', 'soundTake', 'voiceTrack', 'placeVoice', 'tracksOf', 'undo'],
    {
      ...{ project: { fps: 30 }, AUDIO_RATE: RATE, setStatusHint: nothing, useSettings: nothing },
      ...{ renderTimeline: nothing, renderEffects: nothing, programEdited: nothing, checkPlaced: nothing },
    },
  );

// Pieces of sound in which every sample is its own number, from AudioContext time `at`.
const pieces = (at, count, size = 2048) =>
  Array.from({ length: count }, (_, p) => ({
    at: at + (p * size) / RATE,
    s: Float32Array.from({ length: size }, (_x, i) => p * size + i),
  }));

test('a take holds exactly what was said from its start on', () => {
  const t = page();
  const got = [];
  const take = t.soundTake((s) => got.push(...s));
  const all = pieces(10, 6);
  all.slice(0, 4).forEach(take.add); // the edit has not started playing yet
  assert.strictEqual(got.length, 0);
  take.begin(10 + 3000 / RATE);
  all.slice(4).forEach(take.add);
  assert.strictEqual(got[0], 3000);
  assert.ok(got.every((x, i) => x === 3000 + i));
  assert.strictEqual(take.seconds(), (6 * 2048 - 3000) / RATE);
});

test('a microphone that starts late leaves the take in place', () => {
  const t = page();
  const got = [];
  const take = t.soundTake((s) => got.push(...s));
  take.begin(9.5);
  pieces(10, 1).forEach(take.add);
  assert.strictEqual(got.length, RATE / 2 + 2048);
  assert.strictEqual(got[RATE / 2 + 1], 1);
});

test('it goes on a free track, or a new one', () => {
  const t = page();
  const m = { name: 'Voice 1.wav', kind: 'audio', info: { audio: {}, duration: 4 } };
  const clip = (id, track, start, len) => ({
    ...{ id, m, track, start, in: 0, out: len, effects: [], tin: 0, tout: 0 },
  });
  t.tl.clips = [clip(1, 'A1', 0, 20), clip(2, 'A2', 30, 5)];
  t.tl.nextId = 10;
  assert.strictEqual(t.voiceTrack(5), 'A3');
  assert.strictEqual(t.voiceTrack(5, 9), 'A2');
  assert.strictEqual(t.voiceTrack(20, 24), 'A1');
  t.tl.clips.push(clip(3, 'A3', 0, 20), clip(4, 'A2', 0, 20));
  const c = t.placeVoice(m, 5);
  assert.deepStrictEqual([c.track, c.start, c.out], ['A4', 5, 4]);
  assert.strictEqual(t.tracksOf('audio').at(-1).name, 'Voice');
  t.undo();
  assert.deepStrictEqual([t.tl.clips.length, t.tracksOf('audio').length], [4, 3], 'one undo takes back both');
});

test('its file is complete after every piece', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-voice-'));
  const file = newVoiceFile(path.join(dir, 'new'));
  assert.strictEqual(path.basename(file), 'Voice 1.wav');
  const out = openVoiceFile(file, RATE);
  out.write(Float32Array.of(0, 0.5, -1));
  out.write(Float32Array.of(2));
  const b = fs.readFileSync(file);
  assert.deepStrictEqual([b.length, b.readUInt32LE(40), b.readUInt32LE(4)], [56, 12, 48]);
  assert.deepStrictEqual(
    [0, 1, 2, 3].map((i) => b.readIntLE(44 + 3 * i, 3)),
    [0, 0x400000, -0x7fffff, 0x7fffff],
  );
  out.close();
  assert.strictEqual(path.basename(newVoiceFile(path.dirname(file))), 'Voice 2.wav');
  fs.rmSync(dir, { recursive: true });
});
