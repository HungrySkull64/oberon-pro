'use strict';
// Heavy parts made ready ahead: what a part is, when it has to be made again, which goes
// first and how much room they may take.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const nothing = () => {};
const film = { kind: 'video', path: 'film', name: 'film', info: { duration: 60, video: { fpsNum: 30, fpsDen: 1 } } };
const other = { ...film, path: 'other' };

function setUp() {
  const window = {
    project: { w: 1920, h: 1080, rate: '30/1', fps: 30 },
    ...{ STILL_SECONDS: 5, AUDIO_RATE: 48000, WAVE_PER_SECOND: 100 },
    EFFECT_BY_TYPE: new Map([
      ['glow', { kind: 'video' }],
      ['echo', { kind: 'audio' }],
      ['text', { kind: 'layer' }],
    ]),
    ...{ renderTimeline: nothing, renderEffects: nothing, programEdited: nothing, useSettings: nothing },
    ...{ lutShelf: new Map(), reelShelf: new Map(), changed: new Map() },
  };
  const w = load(
    [
      ...['timeline/tracks.js', 'timeline/timeline.js', 'export/plan.js', 'sequences/sequences.js'],
      ...['timeline/links.js', 'timeline/edits.js', 'fx/transition-span.js', 'shapes/made.js', 'subject/stick.js'],
      ...['steady/motion.js', 'fx/clip-effects.js', 'steady/steadied.js'],
      ...['playback/clips.js', 'playback/prepare-plan.js'],
    ],
    [
      ...['tl', 'TRACKS', 'addSequence', 'partAt', 'partCount', 'partSpan', 'partOrder', 'partKey', 'roomFor'],
      ...['readyStretches', 'trackKind'],
    ],
    window,
  );
  const video = w.TRACKS.filter((t) => t.kind === 'video').map((t) => t.id);
  const put = (start, len, more = {}) => {
    const c = { id: w.tl.nextId++, m: film, track: video.at(-1), start, in: 0, out: len, effects: [], tin: 0, tout: 0 };
    w.tl.clips.push(Object.assign(c, more));
    return c;
  };
  const look = { size: { w: 1280, h: 720 }, effects: true, changed: window.changed };
  const keys = (more) => Array.from({ length: w.partCount() }, (_, n) => w.partKey(n, { ...look, ...more }));
  // The parts that look different after `change`.
  const changedBy = (change) => {
    const before = keys();
    change();
    return keys().flatMap((key, n) => (key === before[n] ? [] : [n]));
  };
  return { ...w, window, video, put, keys, changedBy };
}

test('the edit is divided into parts of two seconds, the last one shorter', () => {
  const { put, partCount, partSpan, partAt } = setUp();
  assert.strictEqual(partCount(), 0);
  put(0, 5);
  assert.strictEqual(partCount(), 3);
  assert.deepStrictEqual(plain(partSpan(1)), { from: 2, frames: 60 });
  assert.deepStrictEqual(plain(partSpan(2)), { from: 4, frames: 30 });
  assert.strictEqual(partAt(1.99), 0);
  assert.strictEqual(partAt(60 / 30), 1);
});

test('an uneven frame rate keeps every frame in one part', () => {
  const { put, window, partSpan, partAt } = setUp();
  Object.assign(window.project, { rate: '30000/1001', fps: 30000 / 1001 });
  put(0, 30);
  for (let f = 0; f < 800; f++) {
    const n = partAt(f / window.project.fps);
    assert.strictEqual(n, Math.floor(f / 60), `frame ${f}`);
    assert.ok(partSpan(n).from <= f / window.project.fps + 1e-9);
  }
});

test('what plays next is made first', () => {
  const { partOrder } = setUp();
  assert.deepStrictEqual(plain(partOrder(5, 2)), [2, 3, 4, 1, 0]);
  assert.deepStrictEqual(plain(partOrder(3, 9)), [2, 1, 0]);
  assert.deepStrictEqual(plain(partOrder(0, 0)), []);
});

test('a change only touches the parts where it shows', () => {
  const { put, changedBy } = setUp();
  put(0, 4);
  const c = put(4, 4);
  put(8, 4, { m: other });
  const glow = { id: 1, type: 'glow', on: true, params: { size: 3 } };
  const by = changedBy(() => {
    c.effects = [glow];
  });
  assert.deepStrictEqual(by, [2, 3]);
});

test('sound, and what is picked, changes no pictures', () => {
  const { put, tl, changedBy, TRACKS } = setUp();
  const c = put(0, 4);
  const changes = () => {
    c.effects = [{ id: 1, type: 'echo', on: true, params: {} }];
    tl.selected.add(c.id);
    tl.markIn = 1;
    TRACKS.find((t) => t.kind === 'audio').mute = true;
  };
  assert.deepStrictEqual(changedBy(changes), []);
});

test('undoing brings the ready parts back', () => {
  const { put, keys } = setUp();
  const c = put(0, 4);
  const before = keys();
  c.start = 1;
  assert.notDeepStrictEqual(keys(), before);
  c.start = 0;
  assert.deepStrictEqual(keys(), before);
});

test('hidden tracks, sizes, looks that arrive and changed files count', () => {
  const { put, keys, changedBy, TRACKS, video, window } = setUp();
  put(0, 2, { effects: [{ id: 1, type: 'glow', on: true, params: { look: 'a look' } }] });
  assert.notDeepStrictEqual(keys({ size: { w: 640, h: 360 } }), keys());
  assert.notDeepStrictEqual(keys({ effects: false }), keys());
  assert.deepStrictEqual(
    changedBy(() => window.lutShelf.set('a look', {})),
    [0],
  );
  assert.deepStrictEqual(
    changedBy(() => window.changed.set('film', 5)),
    [0],
  );
  const hide = () => {
    TRACKS.find((t) => t.id === video.at(-1)).hide = true;
  };
  assert.deepStrictEqual(changedBy(hide), [0]);
});

test('a transition reaches into the part before its clip', () => {
  const { put, changedBy } = setUp();
  put(0, 4);
  put(4, 4, { m: other });
  const c = put(8, 4);
  const by = changedBy(() => {
    c.tin = 1;
  });
  assert.deepStrictEqual(by, [3, 4]);
});

test('a change inside a placed sequence counts', () => {
  const { put, changedBy, addSequence } = setUp();
  const inner = addSequence('Inner');
  inner.info = { duration: 4, video: { fpsNum: 30, fpsDen: 1 } };
  inner.work.clips = [{ id: 1, m: film, track: inner.tracks[0].id, start: 0, in: 0, out: 4, effects: [] }];
  put(0, 2);
  put(4, 4, { m: inner });
  const change = () => {
    inner.work.clips = [{ ...inner.work.clips[0], in: 1 }];
  };
  assert.deepStrictEqual(changedBy(change), [2, 3]);
});

test('text that sticks to a subject follows the clip that shows it', () => {
  const { put, changedBy, video } = setUp();
  const under = put(0, 2, { followed: ['reel'] });
  const text = { id: 1, type: 'text', on: true, params: { reel: 'reel', words: 'Hi' } };
  put(0, 4, { m: { kind: 'made', path: '', info: {} }, track: video[0], effects: [text] });
  // The text rests where the subject was last, so its second part changes too.
  const change = () => {
    under.in = 1;
    under.out = 3;
  };
  assert.deepStrictEqual(changedBy(change), [0, 1]);
});

test('room is made with parts nobody will see soon', () => {
  const { roomFor } = setUp();
  const ready = [
    { key: 'near', bytes: 4, rank: 0 },
    { key: 'old', bytes: 4, rank: Infinity },
    { key: 'far', bytes: 4, rank: 9 },
  ];
  assert.deepStrictEqual(plain(roomFor(3, ready, 20)), []);
  assert.deepStrictEqual(plain(roomFor(3, ready, 12)), ['old']);
  assert.deepStrictEqual(plain(roomFor(3, ready, 8)), ['old', 'far']);
  assert.strictEqual(roomFor(3, ready, 4), null, 'what is nearer stays');
});

test('ready parts side by side are one line', () => {
  const { put, readyStretches } = setUp();
  put(0, 9);
  assert.deepStrictEqual(plain(readyStretches([4, 0, 1])), [
    { from: 0, to: 4 },
    { from: 8, to: 9 },
  ]);
});
