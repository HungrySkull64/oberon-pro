'use strict';
// What a social clip puts on the timeline (src/app/social/lay-out.js and moves.js).
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');
const effectFiles = require('./effect-files');

// Letters half as wide as they are high.
const ruler = (p) => (text) => (text.length * p.size) / 2;
const t = load(
  [
    ...effectFiles,
    ...['viewer/on-picture.js', 'project/settings.js', 'shapes/made.js', 'shapes/text-lines.js'],
    ...['shapes/word-times.js', 'timeline/links.js', 'timeline/edits.js', 'timeline/speed.js', 'reframe/refit.js'],
    ...[
      'fx/transition-span.js',
      'fx/layers.js',
      'playback/clips.js',
      'touchup/slips.js',
      'touchup/plan.js',
      'captions/group.js',
    ],
    ...['social/styles.js', 'social/moves.js', 'social/moments.js', 'social/cut.js', 'social/lay-out.js'],
  ],
  [
    ...['SOCIAL_STYLES', 'EFFECT_BY_TYPE', 'TRANSITION_BY_TYPE', 'TRACKS', 'tl', 'cutMoments', 'layOutSocial'],
    ...['fittedWords', 'findEffect', 'clipEnd', 'layersAt', 'paramsAt', 'socialCaptions', 'linkedClip', 'isMade'],
  ],
  {
    project: { w: 1080, h: 1920, rate: '30/1', fps: 30, preset: '9:16' },
    ...{ EXPORT_RATES: {}, reelShelf: new Map(), letterRuler: ruler },
    textWidth: (p, words) => ruler(p)(words),
    CAPTION_LENGTHS: { short: { most: 3, size: 0.1 } },
    newCaptionStyle: () => ({ y: 346 }),
    captionClip: ({ words, from, to }, track, style) => ({
      ...{ id: 1000 + from, m: { kind: 'made', info: {} }, track, start: from, in: 0, out: to - from },
      effects: [{ id: 1, type: 'text', on: true, params: { ...style, words: words.map((w) => w.text).join(' ') } }],
    }),
  },
);

const wide = { kind: 'video', info: { duration: 20, video: { width: 1920, height: 1080 }, audio: {} } };
const tall = { kind: 'video', info: { duration: 9, video: { width: 1080, height: 1920 } } };
const photo = { kind: 'image', info: { video: { width: 800, height: 600 } } };
const song = { kind: 'audio', info: { duration: 60, audio: {} } };
const media = [wide, tall, photo];
const sources = media.map((m) => ({ length: m.info.duration || 0, still: m === photo, seen: null }));

function laidOut(style, more = {}) {
  t.TRACKS.length = 0;
  t.tl.clips = [];
  const { shots } = t.cutMoments(sources, style, { length: 15, bpm: 120 });
  t.layOutSocial({ shots, media, style, lines: ['Look at this', 'And now this one'], ...more });
  const on = (name) => {
    const ids = t.TRACKS.filter((x) => x.name === name).map((x) => x.id);
    return t.tl.clips.filter((c) => ids.includes(c.track)).sort((a, b) => a.start - b.start);
  };
  return { shots, on, end: shots.at(-1).end };
}

test('every style only uses effects, controls and transitions that exist', () => {
  for (const [name, style] of Object.entries(t.SOCIAL_STYLES)) {
    const { on } = laidOut(style, { song: { m: song, from: 4 } });
    for (const c of t.tl.clips)
      for (const e of c.effects) {
        const def = t.EFFECT_BY_TYPE.get(e.type);
        assert.ok(def, `${name}: ${e.type}`);
        const keys = [...Object.keys(e.params), ...Object.keys(e.keys || {})];
        for (const key of keys)
          assert.ok(
            def.params.some((p) => p.key === key),
            `${name}: ${e.type} has no ${key}`,
          );
        for (const list of Object.values(e.keys || {}))
          list.forEach((k, i) => assert.ok(!i || k.t > list[i - 1].t, `${name}: ${e.type} keyframes in order`));
      }
    for (const { type, set = {} } of style.changes.filter(Boolean)) {
      const def = t.TRANSITION_BY_TYPE.get(type);
      assert.ok(def, type);
      for (const key of Object.keys(set))
        assert.ok(
          def.params.some((p) => p.key === key),
          `${type} has no ${key}`,
        );
    }
    assert.ok(on('Words').length === 2);
  }
});

test('there is a picture at every moment, and only clips of another shape are reframed', () => {
  for (const style of Object.values(t.SOCIAL_STYLES)) {
    const { end } = laidOut(style);
    for (let at = 0; at < end - 0.01; at += 0.1)
      assert.ok(t.layersAt(at).some((l) => !t.isMade(l.clip) && l.alpha > 0));
    for (const c of t.tl.clips.filter((x) => media.includes(x.m) && x.track[0] === 'V'))
      assert.strictEqual(!!t.findEffect(c, 'reframe'), c.m !== tall);
  }
});

test('shots from the same part of a clip have their subject found together', () => {
  const at = (source, from, start) => ({ source, in: from, start, end: start + 1 });
  const shots = [at(0, 9, 0), at(1, 2, 1), at(0, 6, 2), at(0, 1, 3), at(2, 0, 4)];
  t.TRACKS.length = 0;
  t.tl.clips = [];
  t.layOutSocial({ shots, media, style: t.SOCIAL_STYLES.punch, lines: [] });
  const ids = t.tl.clips.filter((c) => c.track[0] === 'V' && c.m !== tall && media.includes(c.m));
  const [a, b, c, photoShot] = ids.map((x) => t.findEffect(x, 'reframe').id);
  assert.strictEqual(a, b);
  assert.notStrictEqual(a, c);
  assert.notStrictEqual(a, photoShot);
});

test('the sound of a clip goes with its picture, quietly under a song', () => {
  const { on, end } = laidOut(t.SOCIAL_STYLES.punch, { song: { m: song, from: 4 } });
  const pictures = on('Clips').filter((c) => c.m === wide && c.use === 'video');
  assert.ok(pictures.length);
  for (const c of pictures) assert.strictEqual(t.linkedClip(c).start, c.start);
  assert.ok(t.TRACKS.find((x) => x.id === 'A1').level < -10);
  const [music] = on('Music');
  assert.ok(music.in === 4 && Math.abs(t.clipEnd(music) - end) < 1e-6 && music.tout > 0);
});

test('under talking the song makes way instead', () => {
  laidOut(t.SOCIAL_STYLES.clean, { song: { m: song, from: 0 }, talk: true });
  assert.strictEqual(t.TRACKS.find((x) => x.name === 'Music').duck.under, 'A1');
  assert.ok(!t.TRACKS.find((x) => x.id === 'A1').level);
});

test('the first words are there from the very first picture', () => {
  for (const style of Object.values(t.SOCIAL_STYLES)) {
    const [first] = laidOut(style).on('Words');
    const opacity = t.findEffect(first, 'opacity');
    assert.ok(!opacity || t.paramsAt(opacity, 0).amount === 100);
  }
});

test('words fill their room without going past it', () => {
  const room = { wide: 800, high: 460, most: 184 };
  const look = t.SOCIAL_STYLES.punch.words;
  assert.deepStrictEqual({ ...t.fittedWords('Hi', look, room) }, { words: 'Hi', size: 184 });
  const long = t.fittedWords('these are quite a few more words than would fit in one row', look, room);
  const lines = long.words.split('\n');
  assert.ok(lines.length > 1 && lines.every((l) => (l.length * long.size) / 2 <= 800));
  assert.ok((lines.length * long.size * look.leading) / 100 <= 460);
  assert.ok(t.fittedWords('x'.repeat(400), look, room).size >= 36);
});

test('captions follow the words to where their part of the clip went', () => {
  const words = [
    { text: 'gone', from: 1, to: 1.3 },
    { text: 'um', from: 5, to: 5.2 },
    { text: 'here', from: 5.3, to: 5.6 },
  ];
  const shots = [{ source: 0, start: 2, end: 4, in: 5 }];
  const [caption, ...others] = t.socialCaptions(shots, [{ words }], t.SOCIAL_STYLES.film);
  assert.strictEqual(others.length, 0);
  assert.strictEqual(caption.words.map((w) => w.text).join(' '), 'here');
  assert.ok(Math.abs(caption.from - 2.3) < 0.04 && caption.to <= 4);
});
