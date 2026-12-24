'use strict';
// Checks how recordings are divided for speech recognition, and how words are
// put together from the pieces it gives.
const test = require('node:test');
const assert = require('node:assert');
const { cutPoint, wordsFrom } = require('../src/main/word-parts');
const { load } = require('./window-script');

test('pieces become whole words with their times', () => {
  const words = wordsFrom(['He', 'll', 'o', ',', ' every', 'one', '.', ' '], [1, 1.1, 1.2, 1.4, 2, 2.2, 2.6, 3], 10);
  assert.deepStrictEqual(
    words.map((w) => [w.text, +w.from.toFixed(2), +w.to.toFixed(2)]),
    [
      ['Hello,', 11, 11.3],
      ['everyone.', 12, 12.3],
    ],
  );
  assert.deepStrictEqual(wordsFrom([], []), []);
});

test('a recording is divided in a gap, not in a word', () => {
  const rate = 1000;
  const samples = Float32Array.from({ length: 10 * rate }, (_, i) => (i > 7000 && i < 7600 ? 0 : 0.5));
  const at = cutPoint(samples, rate) / rate;
  assert.ok(at > 7.1 && at < 7.5, `${at}`);
});

test('news of the listening that comes after the words is not passed on', async () => {
  let news;
  let finish;
  const ob = { onWordsProgress: (f) => (news = f), readWords: () => new Promise((done) => (finish = done)) };
  const { wordsOf } = load('touchup/listen.js', ['wordsOf'], { ob, mediaLength: () => 10 });
  const heard = [];
  const words = wordsOf({ path: 'talk.mp4' }, (share) => heard.push(share));
  news(5);
  finish([]);
  assert.deepStrictEqual(await words, []);
  news(10);
  assert.deepStrictEqual(heard, [0.5]);
});
