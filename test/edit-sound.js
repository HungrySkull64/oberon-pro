'use strict';
// Hears an edit in tests as the preview and the export do: the window's scripts plan it, and the
// engine mixes it on its own thread, from real sound files.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { load } = require('./window-script');
const effectFiles = require('./effect-files');
const { mixerFiles } = require('./mixer-files');

const RATE = 48000;
const scripts = [
  ...new Set([
    ...effectFiles,
    'project/settings.js',
    ...['tracks', 'timeline', 'links', 'ramp', 'speed', 'edits'].map((f) => `timeline/${f}.js`),
    'fx/transition-span.js',
    ...['song-shape', 'blend-math', 'mixes', 'stretch'].map((f) => `sound/${f}.js`),
    ...['pace', 'clips'].map((f) => `playback/${f}.js`),
    ...mixerFiles,
  ]),
];

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'edit-sound-'));
process.on('exit', () => {
  try {
    fs.rmSync(folder, { recursive: true, force: true });
  } catch (e) {
    // Windows keeps a file that the engine is still reading ahead in. It is only a made-up
    // sound in the folder for temporary files.
    if (process.platform !== 'win32') throw e;
  }
});

// Writes a sound file: value(n) is sample frame n, both sides alike. Gives its path.
let files = 0;
function soundFile(seconds, value) {
  const frames = Math.round(seconds * RATE);
  const s = Float32Array.from({ length: 2 * frames }, (_, i) => value(i >> 1));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + s.byteLength, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(3, 20); // numbers with a point
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 8, 28);
  head.writeUInt16LE(8, 32);
  head.writeUInt16LE(32, 34);
  head.write('data', 36);
  head.writeUInt32LE(s.byteLength, 40);
  const file = path.join(folder, `${files++}.wav`);
  fs.writeFileSync(file, Buffer.concat([head, Buffer.from(s.buffer)]));
  return file;
}
const tone =
  (hz, level = 1) =>
  (n) =>
    level * Math.sin((2 * Math.PI * hz * n) / RATE);
const soundOf = (seconds, value) => ({
  ...{ path: soundFile(seconds, value), kind: 'audio', info: { audio: {}, duration: seconds } },
});

// The window with an empty edit. names: what else is wanted of it, from `more` scripts too.
function openWindow(names = [], around = {}, more = []) {
  const nothing = () => {};
  return load([...scripts, ...more], [...new Set(['tl', 'TRACKS', 'trackById', 'mixedEdit', 'makeEffect', ...names])], {
    ...{ AUDIO_RATE: RATE, PREROLL: 0.6, preroll: () => 0.6 },
    project: { fps: 30, volume: 0, mono: false, effects: [] },
    ...{ mediaFps: () => 30, renderTimeline: nothing, renderEffects: nothing, programEdited: nothing },
    ...{ checkPlaced: nothing, structuredClone, performance },
    ...around,
  });
}

const pause = () => new Promise((done) => setTimeout(done, 1));

// Reads `seconds` of what has the engine player's readAudio, `most` samples at a time.
async function hear(edit, seconds, most = 12000) {
  const out = new Float32Array(2 * Math.round(seconds * RATE));
  for (let at = 0, misses = 0; at < out.length;) {
    const s = edit.readAudio(Math.min(most, out.length - at));
    out.set(s, at);
    at += s.length;
    if (s.length) continue;
    assert.ok(misses++ < 5000, 'it goes on');
    await pause();
  }
  return out;
}

module.exports = { RATE, scripts, soundFile, soundOf, tone, openWindow, hear, pause };
