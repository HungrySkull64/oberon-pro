'use strict';
// Spotting slips in what was said, from the words speech recognition heard:
// "um"s, stuttered words, and sentences that were started again. No page elements
// here (test/touchup.test.js). words: [{ text, from, to }], in order.

const FILLERS = new Set('um umm uhm uh uhh erm er hm hmm mm mhm'.split(' '));
// Said twice in a row by accident; "very very" or "no no" may well be meant.
const STUTTERS = new Set(
  'a an and are as at because but by can for from he i if in is it my of on or our she so that the then they this to we when with you'.split(
    ' ',
  ),
);
// Words no sentence ends on. Broken-off ones often get a full stop anyway, as the
// speaker went quiet.
const DANGLING = new Set(
  'a an and are as at because but by for from if in is my of or our the to was with your'.split(' '),
);
const SORRY = /\b(sorry|oops|whoops|scratch that|start again|start over|try again|let me rephrase)\b/;
const RETAKE_WITHIN = 25; // seconds between two tries at the same sentence
const LOOSE_WORDS = 3; // words that may lie between a dropped sentence and its next try

const plainWord = (w) => w.text.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');

const endsSentence = (w) => /[.?!]$/.test(w.text) && !DANGLING.has(plainWord(w));

// How many words from i on are said again from j on.
function sameWords(said, i, j) {
  let n = 0;
  while (i + n < j && j + n < said.length && said[i + n] && said[i + n] === said[j + n]) n++;
  return n;
}

// Is what starts at word i dropped and said again from word j? 'sure' when it was
// plainly broken off, 'maybe' when it could be meant, or null.
function saidAgain(words, said, i, j) {
  const n = sameWords(said, i, j);
  if (!n) return null;
  const between = j - i - n;
  if (n === 1) return between === 0 && STUTTERS.has(said[i]) ? 'sure' : null;
  if (SORRY.test(said.slice(i, j).join(' '))) return n >= 2 ? 'sure' : null;
  // A whole sentence said twice may be for effect.
  const finished = endsSentence(words[i + n - 1]);
  if (between === 0) return finished ? 'maybe' : 'sure';
  if (n < 3) return null;
  if (between <= LOOSE_WORDS && !finished) return 'sure';
  return n >= 5 ? 'maybe' : null;
}

// The next try at what starts at word i: { j, sure }, or null.
function nextTry(words, said, i) {
  for (let j = i + 1; j < words.length && words[j].from - words[i].from < RETAKE_WITHIN; j++) {
    const again = saidAgain(words, said, i, j);
    if (again) return { j, sure: again === 'sure' };
  }
  return null;
}

// The slips, in order: { kind: 'um' or 'again', first, next, sure, text }. Taking
// one out removes the words from `first` up to, not including, `next`.
function findSlips(words) {
  const kept = words.map((w, at) => ({ at, plain: plainWord(w) }));
  const spoken = kept.filter((w) => w.plain && !FILLERS.has(w.plain));
  const heard = spoken.map((w) => words[w.at]);
  const said = spoken.map((w) => w.plain);
  const slips = kept
    .filter((w) => FILLERS.has(w.plain))
    .map(({ at, plain }) => ({ kind: 'um', first: at, next: at + 1, sure: true, text: plain }));
  for (let i = 0; i < said.length;) {
    const again = nextTry(heard, said, i);
    if (!again) {
      i++;
      continue;
    }
    const text = heard.slice(i, again.j).map((w) => w.text);
    slips.push({
      kind: 'again',
      first: spoken[i].at,
      next: spoken[again.j].at,
      sure: again.sure,
      text: text.join(' '),
    });
    i = again.sure ? again.j : i + sameWords(said, i, again.j);
  }
  return slips.sort((a, b) => a.first - b.first);
}
