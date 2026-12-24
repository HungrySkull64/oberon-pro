'use strict';
// Editing by words in Touch up: everything said as one row of words, and the cuts that
// taking some of them out makes. No page elements here (test/said.test.js).
//
// A word is { id, text, from, to, who, word }: `who` is the layer it was said on (0 for
// a single clip), `word` the one the speech recognition gave. An id stays the same when
// layers are moved into step.

const WORD_EDGE = 0.02; // seconds into a word that a cut may end (edgeBefore)
const PARAGRAPH_GAP = 1.2; // seconds of quiet that start a new paragraph
const PARAGRAPH_WORDS = 50; // after this many, the next sentence starts one
const OVER_TALK = 0.25; // seconds of someone else talking that are worth a warning

// lists: the words of each layer, or null for one that has none to show.
const saidIn = (lists) =>
  lists
    .flatMap((words, who) => (words || []).map((word, i) => ({ ...word, id: `${who}:${word.at ?? i}`, who, word })))
    .sort((a, b) => a.from - b.from);

// What a layer's own person says, without what its microphone heard of the others.
function ownWords(l, podcast) {
  if (l.role !== 'talk' || !l.words) return null;
  if (!podcast) return l.words;
  return l.words.filter((w) => l.turns.some(([a, b]) => w.from >= a - TALK_EDGE[0] && w.from < b));
}

// The words in paragraphs, as [first, next) places.
function paragraphsOf(said) {
  const starts = [];
  said.forEach((w, i) => {
    const before = said[i - 1];
    const full = i - starts[starts.length - 1] >= PARAGRAPH_WORDS && endsSentence(before);
    if (!before || w.who !== before.who || w.from - before.to > PARAGRAPH_GAP || full) starts.push(i);
  });
  return starts.map((first, n) => [first, starts[n + 1] ?? said.length]);
}

// The first and last place of the sentence word i is in.
function sentenceAt(said, i) {
  const same = (k) => said[k]?.who === said[i].who;
  let [first, last] = [i, i];
  while (same(first - 1) && !endsSentence(said[first - 1])) first--;
  while (same(last + 1) && !endsSentence(said[last])) last++;
  return [first, last];
}

// The seconds that go with the words from place `first` up to `next`: from the quiet
// before them to the quiet before what comes next, or to where the last one dies away.
function spanOfWords(said, first, next, { peaks, perSecond, range }) {
  const edge = (k) => edgeBefore(said, k, peaks, perSecond, range);
  if (next < said.length) return [edge(first), edge(next)];
  const last = said[next - 1];
  const run = loudRuns(peaks, perSecond, ...range).find(([a, b]) => last.from >= a - 0.4 && last.from <= b + 0.4);
  return [edge(first), Math.min(range[1], Math.max(last.to + 0.3, run?.[1] ?? 0) + 0.15)];
}

// The cuts for the words taken out by hand (`out` has their ids), one for each run of them.
function handCuts(said, out, sound) {
  const cuts = [];
  for (let first = 0; first < said.length; first++) {
    if (!out.has(said[first].id)) continue;
    let next = first + 1;
    while (next < said.length && out.has(said[next].id)) next++;
    const [from, to] = spanOfWords(said, first, next, sound);
    const run = said.slice(first, next);
    const text = run.map((w) => w.text).join(' ');
    cuts.push({ kind: 'words', from, to, sure: true, text, said: run.map((w) => w.word), ids: run.map((w) => w.id) });
    first = next;
  }
  return cuts;
}

// Warns of hand cuts that go through what someone else says, whose words may not show it.
function markTalkedOver(cuts, said, layers) {
  const whoOf = new Map(said.map((w) => [w.id, w.who]));
  for (const c of cuts) {
    const own = new Set(c.ids.map((id) => whoOf.get(id)));
    c.over = layers.some((l, who) => l.turns && !own.has(who) && shared(l.turns, c.from, c.to) > OVER_TALK);
  }
  return cuts;
}

// Those cuts together with what was found. What lies inside one of them has nothing left
// to say. The quiet left at the end is counted on past the last words, if those are out.
function withHandCuts(found, hand) {
  const inside = (c) => hand.some((h) => c.from >= h.from - 1e-6 && c.to <= h.to + 1e-6);
  const moved = found.map((c) => {
    const h = c.kind === 'end' && hand.find((x) => x.from < c.from && x.to > c.from);
    return h ? { ...c, from: h.to + c.from - h.from } : c;
  });
  const left = moved.filter((c) => c.to - c.from >= MIN_CUT && !inside(c));
  return [...left, ...hand].sort((x, y) => x.from - y.from || x.to - y.to);
}

// The ids of the words that these cuts take out.
function goneWords(said, cuts) {
  const named = new Set(cuts.flatMap((c) => c.said || []));
  const spans = joinedCuts(cuts);
  let n = 0;
  const gone = said.filter((w) => {
    const at = w.from + WORD_EDGE + 1e-6;
    while (n < spans.length && spans[n][1] <= at) n++;
    return named.has(w.word) || (n < spans.length && spans[n][0] <= at);
  });
  return new Set(gone.map((w) => w.id));
}
