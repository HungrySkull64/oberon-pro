'use strict';
// Reads the words said in a clip, once per file, for Touch up and captions. The
// recognition runs on this computer (src/main/words.js).

const wordsKnown = new Map(); // file path -> its words
const wordsAsked = { path: null, promise: null, progress: null };

// The last of it can arrive after the words themselves: by then it is old news.
wc.onWordsProgress((seconds) => {
  if (wordsAsked.path) wordsAsked.progress(seconds);
});

// Settles with the words in media m, or null if it was stopped. progress(share)
// is told how far it is, 0 to 1.
function wordsOf(m, progress) {
  if (wordsKnown.has(m.path)) return Promise.resolve(wordsKnown.get(m.path));
  wordsAsked.progress = (seconds) => progress(Math.min(1, seconds / (mediaLength(m) || 1)));
  if (wordsAsked.path === m.path) return wordsAsked.promise;
  const promise = wc.readWords(m.path).then(
    (words) => {
      if (wordsAsked.promise === promise) wordsAsked.path = null;
      if (words) wordsKnown.set(m.path, words);
      return words;
    },
    (e) => {
      if (wordsAsked.promise === promise) wordsAsked.path = null;
      throw e;
    },
  );
  Object.assign(wordsAsked, { path: m.path, promise });
  return promise;
}

function stopWords() {
  if (wordsAsked.path) wc.stopWords();
  wordsAsked.path = null;
}
