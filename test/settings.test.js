'use strict';
// A project's settings (src/app/project/settings.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const s = load(
  ['timeline/tracks.js', 'timeline/timeline.js', 'export/plan.js', 'project/settings.js'],
  [
    ...['SHAPES', 'PROJECT_SIZES', 'PROJECT_PRESETS', 'shapeSize', 'shapeOf', 'readSettings'],
    ...['settingsOfVideo', 'unitFrame', 'refitClips'],
  ],
);

test('every shape and size on offer is a size of its own shape', () => {
  for (const shape of Object.keys(s.SHAPES))
    for (const short of Object.keys(s.PROJECT_SIZES)) {
      const { w, h } = s.shapeSize(shape, +short);
      assert.strictEqual(Math.min(w, h), +short, `${shape} ${short}`);
      assert.strictEqual(s.shapeOf(w, h), shape, `${w}×${h}`);
    }
  assert.deepStrictEqual(plain(s.shapeSize('21:9', 1080)), { w: 2560, h: 1080 });
  assert.strictEqual(s.shapeOf(640, 320), 'custom');
});

test('presets are read back just as they are', () => {
  for (const { label, set } of s.PROJECT_PRESETS) {
    const got = plain(s.readSettings(set));
    for (const k of Object.keys(set)) assert.strictEqual(got[k], set[k], label);
  }
});

test('first project files, and nonsense, get usual values', () => {
  const old = plain(s.readSettings({ preset: '9:16', fps: 30 }));
  assert.deepStrictEqual([old.w, old.h, old.rate, old.volume, old.soundRate], [1080, 1920, '30/1', 0, 48000]);
  const odd = plain(s.readSettings({ w: 1081, h: 9e9, rate: '7/1', volume: 99, mono: 'yes', soundRate: 5 }));
  assert.deepStrictEqual(
    [odd.w, odd.h, odd.rate, odd.volume, odd.mono, odd.soundRate],
    [1082, 7680, '30/1', 12, false, 48000],
  );
  assert.strictEqual(s.readSettings(null).preset, '16:9');
});

test('a project can match a video', () => {
  const video = { width: 640, height: 321, fpsNum: 2997, fpsDen: 100 };
  assert.deepStrictEqual(plain(s.settingsOfVideo(video)), { w: 640, h: 322, rate: '30000/1001' });
});

test('effects mean the same at any size', () => {
  assert.deepStrictEqual(plain(s.unitFrame({ w: 3840, h: 2160 })), { w: 1920, h: 1080 });
  assert.deepStrictEqual(plain(s.unitFrame({ w: 720, h: 1280 })), { w: 1080, h: 1920 });
});

test('a new frame rate keeps clips touching, whole and in step', () => {
  const clip = (track, start, end) => ({ track, start, in: 1, out: 1 + end - start });
  const f = (n) => n / 60;
  const clips = [
    clip('V1', 0, f(31)),
    clip('V1', f(31), f(32)),
    clip('V1', f(32), f(33)),
    clip('V1', f(33), f(101)),
    clip('A1', f(33), f(101)),
  ];
  s.refitClips(clips, 24);
  for (const c of clips) {
    for (const t of [c.start, c.start + c.out - c.in]) assert.ok(Math.abs(t * 24 - Math.round(t * 24)) < 1e-6);
    assert.ok(c.out - c.in > 1 / 24 - 1e-9);
  }
  for (let i = 1; i < 4; i++) {
    const before = clips[i - 1];
    assert.ok(clips[i].start >= before.start + before.out - before.in - 1e-9, 'no overlap');
  }
  assert.ok(Math.abs(clips[3].start - f(33)) < 0.06);
});
