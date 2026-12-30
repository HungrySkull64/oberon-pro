'use strict';
// How sounds look on the timeline (src/app/timeline/wave-shape.js), from what the engine
// reads of a real file.
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { load } = require('./window-script');
const { engine } = require('../src/main/engine');
const { ffmpegPath } = require('../src/main/ffmpeg');

const w = load(
  'timeline/wave-shape.js',
  ['wholeWave', 'roughWave', 'waveColumns', 'togetherColumns', 'slicesFor', 'isMono'],
  {},
);
const near = (a, b, by = 0.02) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const steps = (from, to, count) => Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);

// Left: a tone at half strength for the first second. Right: one at a quarter for the second.
async function readTone(stereo) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oberon-wave-'));
  const file = path.join(dir, 'sides.wav');
  const sound = "aevalsrc='0.5*sin(2*PI*100*t)*lt(t,1)|0.25*sin(2*PI*100*t)*gte(t,1)':s=48000:d=2";
  try {
    execFileSync(ffmpegPath(), ['-v', 'error', '-f', 'lavfi', '-i', sound, file]);
    return w.wholeWave(await engine.soundSides(ffmpegPath(), file, stereo, 1000), !stereo, 1000);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
}

test('left and right are read apart, near and far', async () => {
  const wave = await readTone(true);
  assert.strictEqual(wave.sides, 2);
  for (const count of [10, 400]) {
    const [left, right] = [0, 1].map((side) => w.waveColumns(wave, side, steps(0, 2, count)));
    const at = (columns, t) => [...columns.slice(Math.floor((t / 2) * count) * 3)].slice(0, 3);
    // Seen from afar a column holds whole swings; from nearby a part of one.
    if (count === 10) {
      near(at(left, 0.5)[0], -0.5);
      near(at(left, 0.5)[1], 0.5);
      near(at(right, 1.5)[1], 0.25);
    }
    near(at(left, 0.5)[2], 0.5 / Math.SQRT2);
    near(at(right, 1.5)[2], 0.25 / Math.SQRT2);
    assert.deepStrictEqual(at(right, 0.5), [0, 0, 0]);
    assert.deepStrictEqual(at(left, 1.5), [0, 0, 0]);
  }
});

test('from nearby the wave itself is there, without gaps', async () => {
  const wave = await readTone(true);
  const columns = w.waveColumns(wave, 0, steps(0.5, 0.52, 100)); // two swings
  near(columns[25 * 3] + columns[25 * 3 + 1], 0, 0.05); // through the middle after half a swing
  near(columns[12 * 3 + 1], 0.5, 0.05);
  near(columns[37 * 3], -0.5, 0.05);
  for (let i = 3; i < columns.length; i += 3) {
    const apart = Math.max(columns[i] - columns[i - 2], columns[i - 3] - columns[i + 1]);
    assert.ok(apart < 0.05, `a jump of ${apart} at ${i / 3}`);
  }
});

test('backwards it is the same wave, mirrored, and beyond its end there is nothing', async () => {
  const wave = await readTone(true);
  const there = w.waveColumns(wave, 0, steps(0.25, 0.75, 50));
  const back = w.waveColumns(wave, 0, steps(0.75, 0.25, 50));
  for (let i = 0; i < 50; i++) near(back[(49 - i) * 3 + 1], there[i * 3 + 1], 0.001);
  assert.ok(w.waveColumns(wave, 1, steps(3, 4, 5)).every((v) => v === 0));
});

test('mono sound has one side', async () => {
  const wave = await readTone(false);
  assert.strictEqual(wave.sides, 1);
  near(w.waveColumns(wave, 0, steps(0, 1, 10))[4], 0.25); // both mixed
  const mono = (channels) => w.isMono({ info: { audio: { channels } } });
  assert.deepStrictEqual(['mono', '1 channels', 'stereo', '5.1(side)', ''].map(mono), [
    true,
    true,
    false,
    false,
    false,
  ]);
});

test('until it is read there is the rough one, and both sides can be one', () => {
  const rough = w.roughWave([0, 0.5, 0.25, 0], 100);
  assert.deepStrictEqual([...w.waveColumns(rough, 0, [0, 0.04])], [-0.5, 0.5, 0]);
  const both = w.togetherColumns([Float32Array.of(-0.5, 0.25, 0.125), Float32Array.of(-0.25, 0.5, 0.25)]);
  assert.deepStrictEqual([...both], [-0.5, 0.5, 0.25]);
});

test('long recordings are read less closely', () => {
  assert.deepStrictEqual([60, 3600, 36000].map(w.slicesFor), [1000, 480, 200]);
});
