'use strict';
// Speed that changes inside a clip (src/app/timeline/ramp.js), clips that play
// backwards, and that edits keep to both.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const files = [
  ...['tracks', 'timeline', 'links', 'ramp', 'speed', 'edits'].map((f) => `timeline/${f}.js`),
  ...['clip-effects', 'transition-span'].map((f) => `fx/${f}.js`),
  'playback/clips.js',
  'sound/part-edits.js',
];
const names = [
  ...['tl', 'changeSpeed', 'clipLen', 'clipEnd', 'mediaTime', 'timeOfMedia', 'splitClip', 'clearRange'],
  ...['rampTime', 'rampAt', 'rampShape', 'RAMP_SHAPES', 'rampOver', 'shapeOver', 'isRamp', 'speedLabel'],
  ...['srcTime', 'speedNow', 'softCut', 'keepOnlyPart', 'setLength'],
];
const nothing = () => {};
const page = () =>
  load(files, names, {
    ...{ project: { fps: 30 }, EFFECT_BY_TYPE: new Map(), mediaFps: () => 30, blendsOf: () => [] },
    ...{ renderTimeline: nothing, renderEffects: nothing, programEdited: nothing, checkPlaced: nothing },
  });

const near = (a, b, off = 1e-6) => assert.ok(Math.abs(a - b) < off, `${a} should be ${b}`);
const film = { kind: 'video', info: { audio: {}, video: {}, duration: 20 } };
const clip = (id, track, start, from, to, more) => ({
  ...{ id, m: film, track, start, in: from, out: to, effects: [], tin: 0, tout: 0, ...more },
});
const RAMP = [
  { t: 4, v: 1 },
  { t: 6, v: 0.25 },
  { t: 7, v: 0.25 },
  { t: 9, v: 4 },
];

test('the time a ramp takes and where it is agree', () => {
  const t = page();
  for (let s = 0; s <= 20; s += 0.0713) near(t.rampAt(RAMP, t.rampTime(RAMP, s)).s, s, 1e-10);
  near(t.rampTime(RAMP, 7) - t.rampTime(RAMP, 6), 4);
  near(t.rampTime(RAMP, 11) - t.rampTime(RAMP, 9), 0.5);
  near(t.rampTime([{ t: 3, v: 2 }], 5), 1);
});

test('it always moves on, at the speed it says', () => {
  const t = page();
  for (let x = -3; x < 12; x += 0.01) {
    const [a, b] = [t.rampAt(RAMP, x), t.rampAt(RAMP, x + 1e-5)];
    near((b.s - a.s) / 1e-5, a.v, 0.001);
    assert.ok(a.v >= 0.25 - 1e-9 && a.v <= 4 + 1e-9);
  }
});

test('a clip with a ramp lasts whole frames, inside its media', () => {
  const t = page();
  for (const shape of t.RAMP_SHAPES)
    for (const at of [0, 0.03, 0.5, 1])
      for (const back of [false, true]) {
        const c = clip(1, 'V1', 0, 1.3, 19.9);
        t.tl.clips = [c];
        t.changeSpeed([c], { shape: t.rampShape(shape, 18.6, at), back });
        assert.ok(t.isRamp(c.ramp), shape.name);
        near(t.clipLen(c) * 30, Math.round(t.clipLen(c) * 30));
        assert.ok(c.out <= 20 + 1e-9);
        near(t.mediaTime(c, 0), back ? c.out : c.in);
        near(t.mediaTime(c, t.clipEnd(c)), back ? c.in : c.out);
      }
});

test('a shape goes on a clip and comes off it again, either way round', () => {
  const t = page();
  const shape = [
    { at: 0.1, v: 1 },
    { at: 0.7, v: 3 },
  ];
  for (const back of [false, true]) {
    const ramp = t.rampOver(shape, [2, 12], back);
    assert.deepStrictEqual(
      ramp.map((p) => [+p.t.toFixed(9), p.v]),
      back
        ? [
            [5, 3],
            [11, 1],
          ]
        : [
            [3, 1],
            [9, 3],
          ],
    );
    t.shapeOver(ramp, [2, 12], back).forEach((p, i) => near(p.at, shape[i].at));
  }
});

test('cuts and trims change nothing of what is left', () => {
  const t = page();
  for (const more of [{ ramp: RAMP }, { back: true }, { ramp: RAMP, back: true }, { speed: 2, back: true }]) {
    const c = clip(1, 'V1', 1, 3, 12, more);
    t.setLength(c, Math.round(t.clipLen(c) * 30) / 30);
    const whole = { ...c };
    t.tl.clips = [c];
    t.splitClip(c, 2);
    t.clearRange('V1', 2.5, 3);
    assert.strictEqual(t.tl.clips.length, 3);
    near(t.clipEnd(t.tl.clips.find((x) => x.start === 3)), t.clipEnd(whole));
    for (const x of t.tl.clips) {
      for (let at = x.start; at < t.clipEnd(x); at += 0.1) near(t.mediaTime(x, at), t.mediaTime(whole, at));
      near(t.timeOfMedia(x, t.mediaTime(x, x.start + 0.2)), x.start + 0.2);
    }
    const y = t.tl.clips.find((x) => x.start === 3);
    t.keepOnlyPart('V1', 3.2, 3.4);
    near(y.start, 3.2);
    near(t.clipEnd(y), 3.4);
    near(t.mediaTime(y, 3.3), t.mediaTime(whole, 3.3));
  }
});

test('backwards shows the same frames, last first', () => {
  const t = page();
  const c = clip(1, 'V1', 2, 4, 5);
  const frames = () => Array.from({ length: 30 }, (_, i) => Math.floor(t.srcTime(c, 2 + i / 30) * 30 + 1e-6));
  t.tl.clips = [c];
  const forwards = frames();
  t.changeSpeed([c], { back: true });
  assert.deepStrictEqual([c.back, c.in, c.speed], [true, 4, undefined]);
  assert.deepStrictEqual(frames(), forwards.reverse());
  t.changeSpeed([c], { back: false });
  assert.ok(!('back' in c));
});

test('turning a clip round keeps its speed and its ramp on their moments', () => {
  const t = page();
  const c = clip(1, 'V1', 0, 3, 12, { ramp: RAMP });
  t.tl.clips = [c];
  t.changeSpeed([c], { back: true });
  assert.strictEqual(c.ramp, RAMP);
  near(t.speedNow(c, t.timeOfMedia(c, 6.5)), 0.25);
  assert.strictEqual(t.speedLabel(c), '◀ 0.25–4×');
  t.changeSpeed([c], { speed: 1 });
  assert.deepStrictEqual([c.ramp, c.back], [undefined, true]);
});

test('both halves of a pair get the same ramp', () => {
  const t = page();
  const picture = clip(1, 'V1', 0, 2, 10, { link: 1, use: 'video' });
  const sound = clip(2, 'A1', 0, 2, 9, { link: 1, use: 'audio' });
  t.tl.clips = [picture, sound];
  t.changeSpeed([picture], { shape: t.rampShape(t.RAMP_SHAPES[0], 8) });
  assert.deepStrictEqual(sound.ramp, picture.ramp);
  near(t.mediaTime(sound, 5), t.mediaTime(picture, 5));
});

test('sound carries on over a cut in a clip that plays backwards', () => {
  const t = page();
  const c = clip(1, 'A1', 0, 2, 10, { ramp: RAMP, back: true });
  t.tl.clips = [c];
  const right = t.splitClip(c, 3);
  assert.deepStrictEqual([t.softCut(c, 2.9999), t.softCut(right, 3.0001)], [1, 1]);
  assert.ok(t.softCut(c, 0.0001) < 1, 'but starts softly');
});

test('only real ramps are read from a project', () => {
  const t = page();
  assert.ok(t.isRamp(RAMP));
  for (const bad of [
    null,
    [],
    {},
    [{ t: 1, v: 0 }],
    [null],
    [
      { t: 2, v: 1 },
      { t: 2, v: 2 },
    ],
    [{ t: NaN, v: 1 }],
  ])
    assert.ok(!t.isRamp(bad));
});
