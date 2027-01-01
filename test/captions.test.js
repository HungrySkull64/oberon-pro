'use strict';
// Captions: which words go together, when they show, and correcting them
// (src/app/captions/, src/app/shapes/word-times.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const world = {
  TextDecoder,
  tl: { clips: [], nextId: 10 },
  EFFECT_BY_TYPE: new Map([
    ['text', { kind: 'layer' }],
    ['blur', { kind: 'video' }],
  ]),
  SHAPE_KINDS: [],
  snapFrame: (t) => Math.round(t * 30) / 30,
  frameDur: () => 1 / 30,
  clipEnd: (c) => c.start + (c.out - c.in) / (c.speed || 1),
  timeOfMedia: (c, s) => c.start + (s - c.in) / (c.speed || 1),
  crosses: (c, t) => t > c.start + 1e-9 && t < c.start + c.out - c.in - 1e-9,
  unlocked: (c) => c.track !== 'V9',
  endsSentence: (w) => /[.?!]$/.test(w.text),
};
// As in timeline/edits.js.
world.splitClip = (c, t) => {
  const right = { ...c, id: world.tl.nextId++, start: t, in: c.in + (t - c.start) };
  c.out = right.in;
  world.tl.clips.push(right);
  return right;
};
const w = load(
  [
    'shapes/made.js',
    'shapes/text-lines.js',
    'shapes/word-times.js',
    'captions/captions.js',
    'captions/group.js',
    'captions/srt.js',
  ],
  [
    ...[
      'MADE_MEDIA',
      'placeWords',
      'retimeWords',
      'wordsAt',
      'captionText',
      'shareWords',
      'divideCaption',
      'joinCaptions',
    ],
    ...['joinable', 'shareCaptionStyle', 'setOwnStyle', 'wordsOnTimeline', 'groupWords', 'timeCaptions', 'srtText'],
    ...['captionWords', 'captionFileText', 'srtCues', 'captionsOfCues'],
  ],
  world,
);
const near = (a, b) => {
  assert.strictEqual(a.length, b.length);
  a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-6, `${a} is not ${b}`));
};

// Words said one after another, `step` seconds apart.
const speak = (text, from = 0, step = 0.3) =>
  text.split(' ').map((t, i) => ({ text: t, from: from + i * step, to: from + i * step + 0.2 }));
const caption = (text, start, more = {}) => {
  const words = text.split(' ');
  const params = { words: text, size: 50 };
  return {
    ...{ id: start, m: w.MADE_MEDIA, track: 'V2', start, in: 0, out: words.length },
    effects: [{ type: 'text', params }],
    caption: { said: words.map((t, i) => [t, i]) },
    ...more,
  };
};
const texts = (groups) => plain(groups).map((g) => g.map((x) => x.text).join(' '));
const room = { widthOf: (all) => all.join(' ').length, wide: 16, most: 9 };

test('captions end with sentences and at pauses, and never leave one word over', () => {
  const words = [...speak('Hello there. This is one'), ...speak('after a pause', 4)];
  assert.deepStrictEqual(texts(w.groupWords(words, room)), ['Hello there.', 'This is one', 'after a pause']);
  assert.deepStrictEqual(texts(w.groupWords(speak('one two six ten'), { ...room, most: 3 })), ['one two', 'six ten']);
  assert.deepStrictEqual(texts(w.groupWords(speak('incomprehensibilities is long'), room)), [
    'incomprehensibilities',
    'is long',
  ]);
});

test('no word is lost and no caption is too wide', () => {
  const words = speak('the quick brown fox, jumps over the lazy dog and then runs away from all of it');
  const groups = texts(w.groupWords(words, room));
  assert.strictEqual(groups.join(' '), words.map((x) => x.text).join(' '));
  for (const g of groups) assert.ok(g.length <= room.wide, g);
});

test('a caption stays until the next one, unless that is a while away', () => {
  const spans = w.timeCaptions([speak('a b'), speak('c', 1), speak('d', 9)]);
  near(
    plain(spans).flatMap((s) => [s.from, s.to]),
    [0, 1, 1, 1.6, 9, 9.6],
  );
});

test('captions that would start at the same moment follow one another', () => {
  const spans = w.timeCaptions([speak('a', 1), speak('b', 1), speak('c', 1.01)]);
  for (const [i, s] of spans.entries()) assert.ok(s.to > s.from && (!i || s.from >= spans[i - 1].to - 1e-9));
});

test('only words inside a clip count, where the clip is, and a doubled sound once', () => {
  const m = { path: 'a' };
  const c = { m, start: 10, in: 1, out: 2 };
  const heard = new Map([[m, speak('a b c d', 0.5, 0.5)]]);
  const words = plain(w.wordsOnTimeline([c, { ...c }, { m: {}, start: 0, in: 0, out: 9 }], heard));
  assert.deepStrictEqual(
    words.map((x) => [x.text, x.from]),
    [
      ['b', 10],
      ['c', 10.5],
    ],
  );
});

test('words in a clip at another speed are where they are heard', () => {
  const m = { path: 'a' };
  const heard = new Map([[m, speak('a b c', 1, 1)]]);
  const words = w.wordsOnTimeline([{ m, start: 10, in: 1, out: 4, speed: 2 }], heard);
  near(
    words.map((x) => x.from),
    [10, 10.5, 11],
  );
  near(
    words.map((x) => x.to),
    [10.1, 10.6, 11.1],
  );
});

test('correcting a word leaves the times of the others alone', () => {
  const said = [
    ['I', 0],
    ['sore', 1],
    ['the', 2],
    ['see', 3],
  ];
  const times = (text) => w.retimeWords(said, text.split(' ').filter(Boolean), [0, 4]);
  near(times('I saw the sea'), [0, 1, 2, 3]);
  near(times('I the see'), [0, 2, 3]);
  near(times('I sore at the see'), [0, 1, 1 + 5 / 8, 2, 3]);
  near(times('Oh I sore the see'), [0, 0.6, 1, 2, 3]);
  near(times('completely new'), [0, 44 / 15]);
  near(times(''), []);
  near(w.retimeWords([], ['new', 'too'], [2, 4]), [2, 3]);
});

test('the word being said is known at any time, also in plain text', () => {
  const c = caption('a b c', 0);
  assert.deepStrictEqual(
    [-0.1, 0, 1.5, 9].map((t) => w.wordsAt(c, ['a', 'b', 'c'], t).now),
    [-1, 0, 1, 2],
  );
  near(plain(w.wordsAt(c, ['a', 'b', 'c'], 1.5).since), [1.5, 0.5, -0.5]);
  assert.strictEqual(w.wordsAt({ in: 0, out: 4 }, ['a', 'b'], 2.1).now, 1);
});

test('dividing a caption gives each half its words and their times, and joining undoes it', () => {
  const c = caption('one two three', 5);
  world.tl.clips = [c];
  const next = w.divideCaption(c, 'one ', 'two three');
  assert.deepStrictEqual([w.captionText(c), w.captionText(next)], ['one', 'two three']);
  assert.deepStrictEqual([c.out, next.start], [1, 6]);
  near(
    plain(next.caption.said).map((x) => x[1]),
    [1, 2],
  );
  assert.ok(w.joinable(c, next));
  w.joinCaptions(c, next);
  assert.strictEqual(world.tl.clips.length, 1);
  assert.deepStrictEqual(plain(c), plain(caption('one two three', 5)));
  assert.strictEqual(w.divideCaption(c, '', 'one two three'), null);
});

test('a caption cut in two shares its words out by when they are said', () => {
  const c = caption('one two three', 0);
  world.tl.clips = [c];
  const right = world.splitClip(c, 1.5);
  w.shareWords(c, right);
  assert.deepStrictEqual([w.captionText(c), w.captionText(right)], ['one two', 'three']);
  assert.deepStrictEqual(
    plain(w.captionWords([c, right])).map((x) => x.from),
    [0, 1, 2],
  );
});

test('captions share one style, except those with their own', () => {
  const [a, b, own, locked] = [0, 5, 9, 12].map((t) => caption('hi you', t));
  own.caption.own = true;
  locked.track = 'V9';
  world.tl.clips = [a, b, own, locked];
  a.effects = [{ type: 'text', params: { words: 'hi you', size: 80 } }];
  b.effects[0].params.words = 'other words';
  w.shareCaptionStyle(a);
  const sizes = () => world.tl.clips.map((c) => c.effects[0].params.size);
  assert.deepStrictEqual(sizes(), [80, 80, 50, 50]);
  assert.strictEqual(w.captionText(b), 'other words');
  w.setOwnStyle(own, false);
  assert.deepStrictEqual(sizes(), [80, 80, 80, 50]);
});

test('single words sit where they are in their line', () => {
  const lines = [{ text: 'ab c', x: 0, y: 7 }];
  const placed = (align) => plain(w.placeWords(lines, align, (s) => s.length)).map((x) => x.x);
  assert.deepStrictEqual(
    [placed('left'), placed('center'), placed('right')],
    [
      [0, 3],
      [-2, 1],
      [-4, -1],
    ],
  );
});

test('an .srt file numbers the captions and writes their times', () => {
  const file = w.srtText([
    { text: 'Hi', from: 0, to: 1.5 },
    { text: ' ', from: 2, to: 3 },
    { text: 'you', from: 3661.0014, to: 3662 },
  ]);
  assert.strictEqual(file, '1\n00:00:00,000 --> 00:00:01,500\nHi\n\n2\n01:01:01,001 --> 01:01:02,000\nyou\n');
});

test('what was saved as .srt opens the same', () => {
  const captions = [
    { text: 'Hi there', from: 0, to: 1.5 },
    { text: '2027', from: 3661.001, to: 3662 },
  ];
  assert.deepStrictEqual(plain(w.srtCues(w.srtText(captions))), captions);
});

test('.srt files from elsewhere open, however they were written', () => {
  const read = (file) => plain(w.srtCues(file)).map((c) => [c.text, c.from, c.to]);
  const times = '00:00:01,000 --> 00:00:02,500';
  assert.deepStrictEqual(read(`1\r\n${times} X1:10\r\n<i>One</i> {\\an8}line\r\nand two\r\n\r\n`), [
    ['One line and two', 1, 2.5],
  ]);
  assert.deepStrictEqual(read(`${times}\n- Hi\n- Hello`), [['- Hi\n- Hello', 1, 2.5]]);
  assert.deepStrictEqual(read('1\n00:05.5 --> 0:6\nshort times, 1 < 2'), [['short times, 1 < 2', 5.5, 6]]);
  // No empty line between two, one that is out of order, and ones that say or last nothing.
  const messy = `1\n00:00:04,000 --> 00:00:05,000\nlater\n2\n${times}\nfirst\n\n3\n${times}\n\n4\n00:00:03,000 --> 00:00:03,000\nno time`;
  assert.deepStrictEqual(
    read(messy).map((c) => c[0]),
    ['first', 'later'],
  );
  for (const not of ['', 'hello', '1\n2\n3', '00:00:01,000 -->']) assert.deepStrictEqual(read(not), []);
});

test('the letters of a captions file are read right, also in older kinds of file', () => {
  const read = (bytes) => w.captionFileText(Uint8Array.from(bytes));
  assert.strictEqual(read(Buffer.from('\ufeffcafé')), 'café');
  assert.strictEqual(read(Buffer.from('café', 'latin1')), 'café');
  assert.strictEqual(read(Buffer.from('\ufeffcafé', 'utf16le')), 'café');
  assert.strictEqual(read(Buffer.from('\ufeffcafé', 'utf16le').swap16()), 'café');
});

test('captions of a file are never two at once, and their words share the time', () => {
  const cues = [
    { text: 'ab cd', from: 1, to: 4 },
    { text: 'over it', from: 3, to: 5 },
    { text: 'both', from: 3.001, to: 6 },
    { text: 'blink', from: 8, to: 8.001 },
  ];
  const spans = plain(w.captionsOfCues(cues));
  assert.deepStrictEqual(
    spans.map((s) => s.text),
    ['ab cd', 'over it\nboth', 'blink'],
  );
  near(
    spans.flatMap((s) => [s.from, s.to]),
    [1, 3, 3, 6, 8, 8 + 1 / 30],
  );
  assert.deepStrictEqual(spans[0].words, [
    { text: 'ab', from: 1 },
    { text: 'cd', from: 2 },
  ]);
});
