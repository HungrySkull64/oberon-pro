'use strict';
// Watching a clip for Reframe (src/main/subject/): cuts, guessing the subject, and following
// it with the model itself.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ffmpegPath } = require('../src/main/ffmpeg');
const { BALL, makeBallVideo } = require('./ball-video');
const { openGraphs } = require('../src/main/subject/graphs');
const { CELLS, colorsOf, cutFinder } = require('../src/main/subject/cuts');
const { likeliness } = require('../src/main/subject/guess');
const { SIDE } = require('../src/main/subject/outline');
const { boxOf, createWatcher, strideOf } = require('../src/main/subject/watcher');

// An outline that is inside from (left, top) to (right, bottom), 0 to 1.
const block = (left, top, right, bottom) =>
  new Float32Array(SIDE * SIDE).map((_, i) => {
    const [x, y] = [(i % SIDE) / SIDE, Math.floor(i / SIDE) / SIDE];
    return x >= left && x < right && y >= top && y < bottom ? 5 : -5;
  });

test('a cut is a sudden change, a fast move is not', () => {
  const plain = (v) => new Float32Array(CELLS * CELLS * 3).fill(v);
  const isCut = cutFinder();
  const seen = [100, 101, 100, 160, 161, 160].map((v) => isCut(plain(v)));
  assert.deepStrictEqual(seen, [false, false, false, true, false, false]);
  const moving = cutFinder();
  const pan = [0, 10, 28, 48, 70, 88].map((v) => moving(plain(v)));
  assert.ok(!pan.includes(true), 'getting faster');
  assert.ok(moving(plain(155)), 'a cut away from something fast');
  assert.deepStrictEqual([...colorsOf(Buffer.alloc(96 * 96 * 3, 7), 96)].slice(0, 3), [7, 7, 7]);
});

test('a person is likelier than a wall, a lamp post or a crumb', () => {
  const detail = new Float32Array(SIDE * SIDE).fill(5);
  const score = (outline, moving) => likeliness(outline, 0.9, { detail, moving });
  const person = score(block(0.4, 0.2, 0.6, 1));
  for (const other of [block(0, 0, 1, 0.6), block(0.48, 0, 0.52, 1), block(0.5, 0.5, 0.53, 0.55)])
    assert.ok(score(other) < person / 2);
  assert.strictEqual(score(block(0, 0, 0, 0)), 0);
  const [left, right] = [block(0.1, 0.3, 0.3, 0.9), block(0.7, 0.3, 0.9, 0.9)];
  const moving = left.map((v) => (v > 0 ? 40 : 0));
  assert.ok(score(left, moving) > 1.5 * score(right, moving), 'what moves');
});

test('a box has the middle of the area, not of the box', () => {
  assert.strictEqual(boxOf(block(0, 0, 0, 0)), null);
  const arm = block(0.25, 0.25, 0.5, 0.3);
  const both = block(0.5, 0.25, 0.75, 1).map((v, i) => Math.max(v, arm[i]));
  const [left, top, right, bottom, middle] = boxOf(both);
  assert.deepStrictEqual([left, top, right, bottom], [0.25, 0.25, 0.75, 1]);
  assert.ok(middle > 0.6);
});

test('a few looks a second, at any frame rate', () => {
  assert.deepStrictEqual(
    [
      [30, 1],
      [60000, 1001],
      [2, 1],
    ].map(strideOf),
    [10, 20, 1],
  );
});

test('the ball is found by itself and followed, and so is one that is picked', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-watch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'ball.mp4');
  makeBallVideo(file);
  const watcher = createWatcher(openGraphs(), { file, ffmpeg: ffmpegPath(), rate: [30, 1] }, 3);
  const watched = async (looks) => {
    const frames = [];
    for await (const { frame, box } of looks) {
      frames.push(frame);
      assert.ok(Math.abs(box[4] - BALL.x(frame) / 640) < 0.02, `frame ${frame}: at ${box[4]}`);
    }
    return frames;
  };
  assert.deepStrictEqual(await watched(watcher.watch(0, 8)), [0, 3, 6, 7]);
  const seldom = createWatcher(openGraphs(), { file, ffmpeg: ffmpegPath(), rate: [30, 1] }, 10);
  assert.deepStrictEqual(await watched(seldom.watch(0, 8)), [0, 7], 'a short shot');
  const ballAt = (frame) => [{ points: [[BALL.x(frame) / 640, 0.5, 1]] }];
  assert.deepStrictEqual(await watched(watcher.watchThings(4, ballAt(4), 0, 8)), [4, 7, 1, 0]);
  assert.deepStrictEqual(await watched(watcher.watchThings(7, ballAt(7), 7, 8)), [7]);
});
