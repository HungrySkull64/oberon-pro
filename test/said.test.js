'use strict';
// Checks editing by words in Touch up: what taking words out cuts, and which words a cut
// takes with it.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const page = () =>
  load(
    ['touchup/slips.js', 'touchup/plan.js', 'touchup/stack.js', 'touchup/said.js'],
    [
      ...['saidIn', 'ownWords', 'paragraphsOf', 'sentenceAt', 'handCuts', 'markTalkedOver', 'withHandCuts'],
      ...['goneWords', 'planCuts'],
    ],
  );

// Words a third of a second apart, from `at`. "|" waits a second.
function say(text, at = 0) {
  const words = [];
  for (const w of text.split(' ')) {
    if (w !== '|') words.push({ text: w, from: at, to: at + 0.25 });
    at += w === '|' ? 1 : 0.33;
  }
  return words;
}
const peaksOf = (words, seconds) =>
  Float32Array.from({ length: seconds * 100 }, (_, i) =>
    words.some((w) => i / 100 >= w.from - 0.03 && i / 100 < w.to + 0.03) ? 0.2 : 0.002,
  );

// A clip of `seconds` with this said in it, and what is cut when `ids` are taken out.
function clip(text, seconds, at = 1) {
  const w = page();
  const words = say(text, at);
  const said = w.saidIn([words]);
  const sound = { peaks: peaksOf(words, seconds), perSecond: 100, range: [0, seconds] };
  const cut = (places, how = {}) => {
    const out = new Set(places.map((i) => said[i].id));
    const gone = new Set(places.map((i) => words[i]));
    return w.withHandCuts(w.planCuts({ ...sound, words, how: { ...how, gone } }), w.handCuts(said, out, sound));
  };
  const left = (cuts) => {
    const gone = w.goneWords(said, cuts);
    return said
      .filter((x) => !gone.has(x.id))
      .map((x) => x.text)
      .join(' ');
  };
  return { ...{ w, words, said, cut, left } };
}

test('taking words out cuts exactly those, with the quiet after them', () => {
  const { words, cut, left } = clip('one two three | four five six', 6);
  const [only, ...more] = cut([1, 2]);
  assert.strictEqual(more.length, 0);
  assert.strictEqual(only.text, 'two three');
  assert.ok(only.from > words[0].to - 0.02 && only.from <= words[1].from + 0.02, 'it starts between the words');
  assert.ok(only.to > words[3].from - 0.4 && only.to <= words[3].from, 'and ends just before the next');
  assert.strictEqual(left([only]), 'one four five six');
});

test('every single word can be taken out by itself', () => {
  const { words, cut, left } = clip('one two three four five six', 5);
  words.forEach((w, i) => {
    const others = words.filter((x) => x !== w).map((x) => x.text);
    assert.strictEqual(left(cut([i])), others.join(' '));
  });
});

test('words side by side are one cut, others are cuts of their own', () => {
  const { cut } = clip('one two three four five six', 5);
  assert.deepStrictEqual(
    plain(cut([0, 1, 4])).map((c) => c.text),
    ['one two', 'five'],
  );
});

test('without its last sentence, the talk still ends with some quiet', () => {
  const { words, cut, left } = clip('we are done. | oh wait.', 10);
  const cuts = cut([3, 4], { ends: true });
  assert.strictEqual(left(cuts), 'we are done.');
  const end = cuts.find((c) => c.kind === 'end');
  const hand = cuts.find((c) => c.kind === 'words');
  const quiet = hand.from - words[2].to + (end.from - hand.to);
  assert.ok(quiet > 1 && quiet < 1.4, `${quiet} s left after the last word`);
});

test('without its first sentence, the talk starts at the second', () => {
  const { words, cut, left } = clip('so hello. | | we start here.', 10);
  const cuts = cut([0, 1], { ends: true });
  assert.strictEqual(left(cuts), 'we start here.');
  const from = Math.max(...cuts.filter((c) => c.kind !== 'end').map((c) => c.to));
  assert.ok(words[2].from - from < 0.4);
});

test('a slip inside what is taken out is not listed again', () => {
  const { cut } = clip('one um two three', 4);
  assert.deepStrictEqual(
    plain(cut([], { slips: true })).map((c) => c.kind),
    ['um'],
  );
  assert.deepStrictEqual(
    plain(cut([0, 1, 2], { slips: true })).map((c) => c.kind),
    ['words'],
  );
});

test('the words read as paragraphs and sentences', () => {
  const { w, said } = clip('We start here. Then we go. | | And on.', 9);
  assert.deepStrictEqual(plain(w.paragraphsOf(said)), [
    [0, 6],
    [6, 8],
  ]);
  assert.deepStrictEqual(plain(w.sentenceAt(said, 4)), [3, 5]);
  assert.deepStrictEqual(plain(w.sentenceAt(said, 0)), [0, 2]);
  assert.deepStrictEqual(plain(w.paragraphsOf([])), []);
});

test('in a podcast each says their own words, and talking over one is noticed', () => {
  const w = page();
  const ann = { role: 'talk', words: say('hello there Ben | | | | hm', 1), turns: [[0.9, 2.1]] };
  const ben = { role: 'talk', words: say('hi Ann', 3), turns: [[1.5, 3.6]] };
  const layers = [ann, ben, { role: 'music', words: [] }];
  const said = w.saidIn(layers.map((l) => w.ownWords(l, true)));
  assert.strictEqual(said.map((x) => x.text).join(' '), 'hello there Ben hi Ann', 'not what leaked in');
  assert.strictEqual(w.paragraphsOf(said).length, 2);
  const cuts = [
    { from: 0.9, to: 1.3, ids: [said[0].id] },
    { from: 1.3, to: 2.1, ids: [said[1].id, said[2].id] },
  ];
  assert.deepStrictEqual(
    w.markTalkedOver(cuts, said, layers).map((c) => c.over),
    [false, true],
  );
});
