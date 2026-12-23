'use strict';
// A video with uneven gaps between its frames, as phones and screen recorders make: its
// numbers must be the same pictures wherever reading starts, in the engine too
// (src/main/frame-numbers.js).
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { engine } = require('../src/main/engine');
const { ffmpegPath } = require('../src/main/ffmpeg');
const { readFrom } = require('../src/main/frame-numbers');

const SIZE = 32;
const RATE = [52, 1];

// Each frame is one gray, lighter than the one before; in places every other is missing.
function makeUnevenVideo(file) {
  const source = `color=c=black:s=${SIZE}x${SIZE}:r=60:d=4,format=gray,geq=lum=N,select='not(lt(mod(n,37),9)*mod(n,2))'`;
  const args = ['-f', 'lavfi', '-i', source, '-fps_mode', 'passthrough', '-c:v', 'libx264', '-qp', '0'];
  execFileSync(ffmpegPath(), ['-v', 'error', '-y', ...args, '-pix_fmt', 'yuv444p', '-color_range', 'pc', file]);
}

function graysFrom(file, first, count) {
  const { time, filter } = readFrom(first, RATE);
  const how = ['-vf', `${filter},format=rgba`, '-fps_mode', 'passthrough', '-frames:v', String(count)];
  const args = ['-v', 'error', '-ss', time, '-i', file, ...how, '-f', 'rawvideo', 'pipe:1'];
  const pixels = execFileSync(ffmpegPath(), args);
  return Array.from({ length: count }, (_, i) => pixels[i * SIZE * SIZE * 4]);
}

test('a frame number is the same picture wherever reading starts', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-uneven-'));
  try {
    const file = path.join(dir, 'uneven.mp4');
    makeUnevenVideo(file);
    const grays = graysFrom(file, 40, 30);
    assert.ok(new Set(grays).size > 20);
    assert.deepStrictEqual(graysFrom(file, 0, 70).slice(40), grays);
    const player = new engine.Player({
      ffmpeg: ffmpegPath(),
      path: file,
      width: SIZE,
      height: SIZE,
      fpsNum: RATE[0],
      fpsDen: RATE[1],
      hasVideo: true,
      hasAudio: false,
    });
    for (const n of [40, 47, 69]) assert.strictEqual((await player.exactFrame(n)).data[0], grays[n - 40], `frame ${n}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
