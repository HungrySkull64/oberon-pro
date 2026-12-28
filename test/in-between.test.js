'use strict';
// Which clips get pictures drawn in between, and for which moments
// (src/app/timeline/in-between.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const nothing = () => {};
const files = [
  ...['tracks', 'timeline', 'links', 'ramp', 'speed', 'in-between'].map((f) => `timeline/${f}.js`),
  ...['clip-effects', 'transition-span'].map((f) => `fx/${f}.js`),
  'playback/clips.js',
];
const names = ['tl', 'changeSpeed', 'isSmooth', 'shownTime', 'timesToShow', 'clipEnd', 'srcTime'];
const page = () =>
  load(files, names, {
    ...{ project: { fps: 30 }, EFFECT_BY_TYPE: new Map(), mediaFps: () => 30, blendsOf: () => [] },
    ...{ renderTimeline: nothing, renderEffects: nothing, programEdited: nothing, checkPlaced: nothing },
  });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} should be ${b}`);
const film = { kind: 'video', info: { video: {}, duration: 20 } };
const clip = (more) => ({
  ...{ id: 1, m: film, track: 'V1', start: 2, in: 4, out: 10, effects: [], tin: 0, tout: 0, ...more },
});

test('only a slowed video keeps the wish, and only for as long as it is slow', () => {
  const t = page();
  const c = clip();
  t.tl.clips = [c];
  t.changeSpeed([c], { speed: 2, smooth: true });
  assert.ok(!('smooth' in c));
  t.changeSpeed([c], { speed: 0.5, smooth: true });
  assert.ok(c.smooth && t.isSmooth(c));
  t.changeSpeed([c], { back: true });
  assert.ok(t.isSmooth(c), 'turning it round leaves it');
  t.changeSpeed([c], { speed: 1 });
  assert.ok(!('smooth' in c));
  const ramp = [
    { t: 4, v: 1 },
    { t: 6, v: 0.25 },
  ];
  assert.ok(t.isSmooth(clip({ ramp, smooth: true })));
  assert.ok(!t.isSmooth(clip({ speed: 0.5 })), 'an older project looks as it did');
  assert.ok(!t.isSmooth(clip({ speed: 0.5, smooth: true, m: { kind: 'sequence', info: { video: {} } } })));
});

test('what follows the picture goes by its frame, or by the moment it was drawn for', () => {
  const t = page();
  near(t.shownTime(clip(), 1.05), 31 / 30);
  near(t.shownTime(clip({ speed: 0.5, smooth: true }), 1.05), 1.05);
});

test('a picture is listed for every frame of the edit, either way', () => {
  const t = page();
  for (const more of [{}, { back: true }]) {
    const c = clip({ speed: 0.25, smooth: true, ...more });
    t.tl.clips = [c];
    const shown = Array.from({ length: 60 }, (_, i) => t.srcTime(c, 3 + i / 30));
    const times = plain([...t.timesToShow(c, shown[0], !!c.back)]);
    shown.forEach((s, i) => near(times[i], s));
    assert.ok(t.clipEnd(c) - 3 - times.length / 30 < 0.05, 'to its end');
    // A sequence that plays backwards goes the other way through its clips.
    const turned = plain([...t.timesToShow(c, shown[59], !c.back)]);
    shown.reverse().forEach((s, i) => near(turned[i], s));
  }
});

test('an export has its own frame rate, and starts where it is marked', () => {
  const t = page();
  const c = clip({ speed: 0.5, smooth: true });
  t.tl.clips = [c];
  const every = { from: 2.5, fps: 24 };
  const times = t.timesToShow(c, t.srcTime(c, 2.5), false, every);
  for (const i of [0, 1, 50]) near(times[i], t.srcTime(c, 2.5 + i / 24));
});

test('hours of slow motion are listed a part at a time', () => {
  const t = page();
  const c = clip({ m: { ...film, info: { video: {}, duration: 9000 } }, in: 0, out: 7200, speed: 0.5, smooth: true });
  t.tl.clips = [c];
  const times = t.timesToShow(c, 0, false);
  assert.ok(times.length < 10000);
  near(t.timesToShow(c, times.at(-1), false)[0], times.at(-1));
});
