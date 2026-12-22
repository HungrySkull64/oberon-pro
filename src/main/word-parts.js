'use strict';
// The sums behind speech recognition (test/words.test.js): where to divide a long
// recording, and putting the pieces of words it gives back together.

const PIECE = 0.1; // seconds a piece of a word lasts, about

// Where to divide `samples`: the quietest moment of their second half, so that no
// word is cut in two.
function cutPoint(samples, rate) {
  const step = Math.floor(rate / 50);
  const steps = Math.floor(samples.length / step);
  const loud = new Float64Array(steps);
  for (let i = 0; i < steps * step; i++) loud[Math.floor(i / step)] += Math.abs(samples[i]);
  const reach = 7; // steps either side: about 0.3 s in all
  let best = [Infinity, steps];
  for (let i = Math.max(reach, Math.floor(steps / 2)); i < steps - reach; i++) {
    const sum = loud.subarray(i - reach, i + reach + 1).reduce((a, b) => a + b, 0);
    if (sum < best[0]) best = [sum, i];
  }
  return Math.floor(best[1] * step + step / 2);
}

// Pieces such as ' look', 'ing', '.' and when each was heard, as whole words:
// { text, from, to }, in seconds, `offset` later.
function wordsFrom(pieces, times, offset = 0) {
  const words = [];
  pieces.forEach((piece, i) => {
    const text = piece.replace(/^[ \u2581]+/, '');
    if (!text) return;
    const from = offset + times[i];
    const last = words[words.length - 1];
    const letters = /[\p{L}\p{N}]/u.test(text);
    if (!last || (text !== piece && letters)) words.push({ text, from, to: from + PIECE });
    else {
      last.text += text;
      if (letters) last.to = from + PIECE;
    }
  });
  return words.filter((w) => /[\p{L}\p{N}]/u.test(w.text));
}

module.exports = { cutPoint, wordsFrom };
