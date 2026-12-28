'use strict';
// Text and shapes that stick to a subject (src/app/subject/stick.js), and the blur that
// follows one (src/app/fx/effects/cover.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const files = require('./effect-files');

const stub = { append() {}, addEventListener() {}, hidden: false };
const reels = new Map();
const w = load(
  [
    'project/settings.js',
    'timeline/ramp.js',
    'subject/reel.js',
    'subject/picks.js',
    'subject/path.js',
    ...files,
    'fx/spots.js',
    'viewer/on-picture.js',
    'shapes/made.js',
    'timeline/edits.js',
    'playback/clips.js',
    'subject/stick.js',
    'timeline/speed.js',
    'timeline/in-between.js',
    'project/project-file.js',
  ],
  [
    ...['tl', 'makeEffect', 'withParam', 'withKey', 'madeEffect', 'MADE_MEDIA', 'splitClip', 'mediaTime', 'coverPlace'],
    ...['carryOf', 'stickOn', 'letGo', 'framesUnder', 'readExtras'],
  ],
  {
    $: () => stub,
    make: () => stub,
    ResizeObserver: class {
      observe() {}
    },
    project: { w: 1920, h: 1080, fps: 10, preset: '16:9' },
    mediaFps: (m) => m.fps || 10,
    effectOf: (c, id) => c.effects.find((e) => e.id === id),
    reelShelf: reels,
    subjectPath: (reel) => reel.path,
  },
);
const { tl } = w;

const VIDEO = { kind: 'video', name: 'v', fps: 10, info: { duration: 100, video: { width: 1920, height: 1080 } } };
// A subject that goes right by a hundredth of the picture a frame, growing from 0.1 to twice that at frame 50.
const place = (i) => {
  const [x, size] = [0.1 + i / 100, 0.1 + i / 500];
  return { x, y: 0.5, size, box: [x - 0.05, 0.4, x + 0.05, 0.6] };
};
const reel = (id, first = 0, count = 51) => ({
  id,
  first,
  count,
  rate: [10, 1],
  shape: [16, 9],
  path: Array.from({ length: count }, (_, i) => place(first + i)),
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

// A video on V1 and a text over it on V2, stuck to the subject at time t.
function stuck({ at = 0, video = {}, text = {}, params = {} } = {}) {
  reels.clear();
  reels.set('r', reel('r'));
  const on = { id: 1, m: VIDEO, track: 'V1', start: 0, in: 0, out: 5, effects: [], tin: 0, tout: 0, ...video };
  const e = w.makeEffect('text', { x: 100, y: -200, ...params });
  const c = { id: 2, m: w.MADE_MEDIA, track: 'V2', start: 0, in: 0, out: 5, effects: [e], tin: 0, tout: 0, ...text };
  Object.assign(tl, { clips: [on, c], nextId: 3 });
  w.stickOn(c, e.id, reels.get('r'), on, at);
  return { on, c, e };
}

test('it stays where it is at first, and then goes along', () => {
  const { c } = stuck({ at: 1 });
  near(w.carryOf(c, 1).x, 0);
  near(w.carryOf(c, 2).x, 192); // ten frames, a hundredth of 1920 each
  near(w.carryOf(c, 0).x, -192);
  near(w.carryOf(c, 2).y, 0);
  assert.strictEqual(w.carryOf(c, 2).scale, 1);
});

test('growing along keeps its place beside the subject', () => {
  const { c } = stuck({ params: { grows: 'along' } });
  const { x, scale } = w.carryOf(c, 4.9);
  near(scale, 0.198 / 0.1);
  // It was 100 + 768 to the right of the subject, which is now at 0.59.
  near(100 * scale + x - (0.59 - 0.5) * 1920, 868 * scale);
});

test('it stays on the subject when the video is moved, cut, sped up or resized', () => {
  const { on, c } = stuck();
  const before = w.carryOf(c, 2).x;
  w.splitClip(on, 1.5);
  near(w.carryOf(c, 2).x, before);
  const [, right] = tl.clips.filter((x) => x.m === VIDEO);
  right.start = 2.5;
  near(w.carryOf(c, 3).x, before);
  right.speed = 2;
  near(w.carryOf(c, 2.75).x, before);
  right.effects = [w.makeEffect('transform', { scale: 200, x: 50 })];
  near(w.carryOf(c, 2.75).x, (0.3 - 0.5) * 1920 * 2 + 50 - (0.1 - 0.5) * 1920);
});

test('it goes along with what Reframe shows of the video', () => {
  const { on, c } = stuck();
  const before = w.carryOf(c, 1);
  on.effects = [w.makeEffect('reframe', { size: 200 })]; // without a track, the middle
  near(before.x, 192);
  near(w.carryOf(c, 1).x, (0.2 - 0.5) * 1920 * 2 - (0.1 - 0.5) * 1920);
});

test('it stays on the subject when the video plays backwards or its speed changes on the way', () => {
  const { on, c } = stuck({ video: { back: true } });
  near(w.carryOf(c, 1).x, -192); // the video's frame 49 at first, and 39 a second later
  assert.deepStrictEqual(plain(w.framesUnder(c, on)), [0, 50]);
  delete on.back;
  on.ramp = [
    { t: 0, v: 1 },
    { t: 1, v: 2 },
  ];
  near(w.carryOf(c, 1).x - w.carryOf(c, 0).x, (Math.floor(w.mediaTime(on, 1) * 10 + 1e-6) / 100) * 1920);
});

test('beyond the video it holds, and without it it rests', () => {
  const { on, c } = stuck({ video: { out: 3 } });
  near(w.carryOf(c, 4.5).x, w.carryOf(c, 2.9).x);
  tl.clips = tl.clips.filter((x) => x !== on);
  assert.deepStrictEqual(plain(w.carryOf(c, 2)), { x: 0, y: 0, scale: 1 });
});

test('a correction changes nothing at the moment it is made', () => {
  const { on, c, e } = stuck({ params: { grows: 'along' } });
  const before = w.carryOf(c, 2);
  reels.set('r2', { ...reel('r2'), path: reel('r2').path.map((p) => ({ ...p, x: p.x + 0.2, size: p.size * 1.5 })) });
  w.stickOn(c, e.id, reels.get('r2'), on, 2);
  for (const key of ['x', 'y', 'scale']) near(w.carryOf(c, 2)[key], before[key]);
  assert.deepStrictEqual(plain(on.followed), ['r', 'r2']);
});

test('let go, it rests where it was carried to, keyframes too', () => {
  const { c, e } = stuck({ params: { grows: 'along', size: 100 } });
  c.effects = w.withKey(c.effects, e.id, 'x', 0, 10);
  const { x, y, scale } = w.carryOf(c, 2);
  c.effects = w.letGo(c, 2);
  const { params, keys } = w.madeEffect(c);
  near(params.y, -200 * scale + y);
  near(params.size, 100 * scale);
  near(keys.x[0].v, 10 * scale + x);
  assert.strictEqual(params.reel, '');
  assert.strictEqual(w.carryOf(c, 3).x, 0);
});

test('only what shows under it is followed, across short cuts but not far ones', () => {
  const piece = (id, start, from, to) => ({ id, m: VIDEO, track: 'V1', start, in: from, out: to, effects: [] });
  const c = { id: 9, m: w.MADE_MEDIA, track: 'V2', start: 1, in: 0, out: 4, effects: [w.makeEffect('text')] };
  const pieces = [piece(1, 0, 10, 12), piece(2, 2, 14, 15), piece(3, 3, 60, 70), piece(4, 13, 16, 18)];
  tl.clips = [...pieces, c];
  assert.deepStrictEqual(plain(w.framesUnder(c, pieces[0])), [110, 150]);
  assert.deepStrictEqual(plain(w.framesUnder(c, pieces[2])), [600, 620]);
});

test('a project keeps what was followed on a clip, unless it is damaged', () => {
  const read = (followed) => {
    const clip = { followed };
    w.readExtras(clip);
    return plain(clip);
  };
  assert.deepStrictEqual(read(['r']), { followed: ['r'] });
  assert.deepStrictEqual(read('r'), {});
});

test('the blur is around the subject, and nowhere without one', () => {
  reels.clear();
  reels.set('r', reel('r'));
  const { uMiddle, uHalf } = w.coverPlace({ reel: 'r' }, 2);
  near(uMiddle[0], 0.3);
  near(uHalf[1], 0.1);
  near(w.coverPlace({ reel: 'r' }, 99).uMiddle[0], 0.6); // held past the end
  assert.deepStrictEqual(plain(w.coverPlace({ reel: 'gone' }, 2).uHalf), [0, 0]);
});
