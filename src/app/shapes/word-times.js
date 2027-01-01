'use strict';
// When each word of a text is said, for text that shows its words one after another
// (test/captions.test.js). Times are seconds in the clip's own time. No page
// elements here.
//
// A caption knows when its words were said: clip.caption.said, [[word, time], ...].
// Its text can be corrected anywhere, so the times of the words it has now are
// worked out from that each time. Any other text spreads its words over the clip.

const wordsIn = (text) => text.split(/\s+/).filter(Boolean);

// A start for each word between two times; longer words take longer.
function spreadTimes(words, [from, to]) {
  const total = words.reduce((sum, w) => sum + w.length + 1, 0);
  let before = 0;
  return words.map((w) => {
    const at = from + ((to - from) * before) / total;
    before += w.length + 1;
    return at;
  });
}

// The times of `words`, which were `said` before someone changed them. Words that
// are the same at the start and the end keep theirs; the ones between share what is left.
function retimeWords(said, words, [from, to]) {
  const same = (i, j) => said[i][0] === words[j];
  const least = Math.min(said.length, words.length);
  let head = 0;
  while (head < least && same(head, head)) head++;
  let tail = 0;
  while (tail < least - head && same(said.length - 1 - tail, words.length - 1 - tail)) tail++;
  // Words that were only put in share the time of the word beside them.
  if (head + tail === said.length && words.length > said.length) {
    if (head) head--;
    else if (tail) tail--;
  }
  const times = said.map(([, at]) => at);
  const after = said.length - tail;
  const between = [times[head] ?? from, times[after] ?? to];
  return [
    ...times.slice(0, head),
    ...spreadTimes(words.slice(head, words.length - tail), between),
    ...times.slice(after),
  ];
}

// The start of each of these words in text clip c.
function wordTimes(c, words) {
  const span = [c.in, c.out];
  return c.caption ? retimeWords(c.caption.said, words, span) : spreadTimes(words, span);
}

// What is said at time t in the clip: `now` is the place of the word being said, or -1
// before the first, and `since` how long ago each word started, below 0 for those to come.
function wordsAt(c, words, t) {
  const since = wordTimes(c, words).map((at) => t - at);
  return { now: since.filter((s) => s >= -1e-6).length - 1, since };
}
