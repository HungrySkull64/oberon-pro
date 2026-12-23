'use strict';
// Finding and following a subject (src/main/subject/), with the model itself.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ffmpegPath } = require('../src/main/ffmpeg');
const { BALL, makeBallVideo } = require('./ball-video');
const { alike, fastestRight, openGraphs, threadsFor } = require('../src/main/subject/graphs');
const { createFollower } = require('../src/main/subject/follower');
const { newMemory, remember, recall, SLOTS, TOKENS, POINTER } = require('../src/main/subject/memory');
const { SIDE, toLevels, fromLevels, joined, bestOutline, pieceOutline } = require('../src/main/subject/outline');

const seen = (frame) => ({ frame, memory: new Float32Array(TOKENS), pointer: new Float32Array(POINTER) });

test('it remembers where it was picked and the latest frames', () => {
  const bank = newMemory([seen(0)]);
  for (let f = 1; f <= 30; f++) remember(bank, seen(f));
  assert.strictEqual(bank.recent.length, 15);
  const { ages, used, pointersUsed } = recall(bank, 31);
  assert.deepStrictEqual([...ages].map(Number), [6, 0, 1, 2, 3, 4, 5]);
  assert.deepStrictEqual(
    [used, pointersUsed].map((l) => l.reduce((a, b) => a + b)),
    [SLOTS, 16],
  );
  assert.deepStrictEqual([...recall(newMemory([seen(9)]), 8).used], [1, 0, 0, 0, 0, 0, 0]);
});

test('outlines keep their edge as levels', () => {
  assert.deepStrictEqual([...toLevels([-20, -0.5, 0.5, 20])], [0, 7, 8, 15]);
  assert.deepStrictEqual(
    [...fromLevels([0, 7, 8, 15])].map((v) => v > 0),
    [false, false, true, true],
  );
  assert.deepStrictEqual([...joined([Float32Array.of(1, -1), Float32Array.of(-2, 3)])], [1, 3]);
});

test('one click means the whole thing, unless that looks doubtful', () => {
  const outlines = new Float32Array(4 * SIDE * SIDE).fill(5);
  assert.strictEqual(bestOutline(outlines, [0.9, 0.6, 0.9, 0.5], 1).i, 1);
  assert.strictEqual(bestOutline(outlines, [0.9, 0.2, 0.9, 0.5], 1).i, 2);
  assert.strictEqual(bestOutline(outlines, [0.1, 0.2, 0.9, 0.5], 2).i, 0);
  outlines.fill(0.1, 1.5 * SIDE * SIDE, 2 * SIDE * SIDE); // half of the whole is a guess
  assert.strictEqual(bestOutline(outlines, [0.9, 0.6, 0.9, 0.5], 1).i, 2);
});

test('a piece of a thing is less than nearly all of it, unless a size is asked for', () => {
  const cells = SIDE * SIDE;
  const outlines = new Float32Array(4 * cells).fill(-5);
  [0, 1000, 950, 300].forEach((n, i) => outlines.fill(5, i * cells, i * cells + n));
  const good = [0.9, 0.8, 0.9, 0.5];
  const within = new Uint8Array(cells).fill(15, 0, 1000);
  assert.strictEqual(pieceOutline(outlines, good, { within }).i, 3);
  assert.strictEqual(pieceOutline(outlines, [0.9, 0.8, 0.9, 0.3], { within }).i, 2, 'a ball has no pieces');
  assert.deepStrictEqual(
    [0, 1, 2].map((size) => pieceOutline(outlines, good, { size }).i),
    [1, 2, 3],
  );
});

test('a wrong answer from a graphics card is noticed', () => {
  const answer = (...v) => ({ a: { data: v } });
  assert.ok(alike(answer(1, 2.01), answer(1, 2)));
  assert.ok(!alike(answer(1, 3), answer(1, 2)));
  assert.ok(!alike(answer(NaN, 2), answer(1, 2)));
});

test('the fastest of the cards and the processor is used, if it is right', () => {
  const tried = (where, ms, v) => ({ where, ms, answer: { a: { data: [v] } } });
  const tries = [
    tried('processor', 90, 1),
    tried('slow card', 200, 1),
    tried('fast card', 9, 1),
    tried('broken', 2, 5),
  ];
  assert.strictEqual(fastestRight(tries).where, 'fast card');
  assert.strictEqual(fastestRight(tries.slice(0, 2)).where, 'processor');
});

test('a core is left for the window', () => {
  assert.deepStrictEqual([1, 2, 4, 8, 12, 32].map(threadsFor), [1, 1, 3, 4, 6, 8]);
});

test('a ball is found with a click and followed, ahead and back', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-subject-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'ball.mp4');
  makeBallVideo(file);
  const follower = createFollower(openGraphs(), { file, ffmpeg: ffmpegPath(), rate: [30, 1], still: false });
  // How far across the outline's middle is, and how much of the picture it covers.
  const measure = (outline) => {
    let [n, across] = [0, 0];
    outline.forEach((v, i) => {
      if (v > 7.5) [n, across] = [n + 1, across + (i % SIDE)];
    });
    return { x: across / n / SIDE, part: n / SIDE ** 2 };
  };
  const whole = (Math.PI * BALL.radius ** 2) / (640 * 360);
  const right = (outline, frame) => {
    const { x, part } = measure(outline);
    assert.ok(Math.abs(x - BALL.x(frame) / 640) < 0.01, `frame ${frame}: at ${x}`);
    assert.ok(Math.abs(part - whole) < whole / 10, `frame ${frame}: ${part} of the picture`);
  };
  const things = [{ points: [[BALL.x(2) / 640, 0.5, 1]] }];
  right((await follower.pick(2, things))[0], 2);
  for (const [end, expected] of [
    [8, [3, 4, 5, 6, 7]],
    [0, [1, 0]],
  ]) {
    const frames = [];
    for await (const { frame, outline } of follower.follow(2, things, end)) {
      frames.push(frame);
      right(outline, frame);
    }
    assert.deepStrictEqual(frames, expected);
  }
});
