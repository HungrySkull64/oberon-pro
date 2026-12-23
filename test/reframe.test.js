'use strict';
// The Reframe effect's sums: where the subject was seen (reframe/track.js), where the camera
// points (camera.js), and making a version in another shape (refit.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const effectFiles = require('./effect-files');

const t = load(
  [...effectFiles, 'viewer/on-picture.js', 'project/settings.js', 'shapes/made.js', 'reframe/refit.js'],
  [
    ...['isTrack', 'trackFrom', 'trackWith', 'shotsOf', 'framesOfPick', 'cameraAt', 'viewOf', 'restsOf', 'easedAt'],
    ...['makeEffect', 'findEffect', 'clipsRefitted', 'needsReframe', 'MADE_MEDIA', 'drawingOrder'],
  ],
  {
    ...{ project: { w: 1080, h: 1920 }, EXPORT_RATES: {} },
    reelShelf: new Map([['r', { shape: [16, 9] }]]),
  },
);

const WIDE = { w: 1920, h: 1080 };
const TALL = { w: 1080, h: 1920 };
// A look with the subject's middle at x, a tenth of the picture wide.
const look = (frame, x, more = {}) => ({
  frame,
  box: [Math.max(0, x - 0.05), 0.2, Math.min(1, x + 0.05), 1, x],
  ...more,
});
const about = { rate: [30, 1], first: 0, end: 300 };
const values = (track, more = {}) => ({ track, size: 100, steady: 50, x: 0, y: 0, ...more });
const middle = (track, time, more) => {
  const at = t.cameraAt(values(track, more), time, WIDE, TALL);
  return at.x + at.w / 2;
};
const every10 = (x) => Array.from({ length: 30 }, (_, i) => look(i * 10, x(i / 3)));

test('the view fills the frame, whatever the two shapes', () => {
  assert.deepStrictEqual(plain(t.viewOf(WIDE, TALL)), [(9 / 16) ** 2, 1]);
  assert.deepStrictEqual(plain(t.viewOf(TALL, WIDE)), [1, (9 / 16) ** 2]);
  assert.deepStrictEqual(plain(t.viewOf(WIDE, WIDE)), [1, 1]);
});

test('without a subject the middle shows, and a damaged track is no track', () => {
  for (const track of [null, 'x', {}, { ...about, looks: [[0, 5]], cuts: [], picked: [] }, t.trackFrom([], about)])
    assert.strictEqual(middle(track, 3), 0.5);
});

test('the camera holds still for a subject that only sways', () => {
  const track = t.trackFrom(
    every10((s) => 0.3 + 0.02 * Math.sin(s * 5)),
    about,
  );
  const seen = [0, 1.1, 3.7, 9.9].map((s) => middle(track, s));
  assert.ok(Math.abs(seen[0] - 0.3) < 0.01, `${seen}`);
  assert.ok(seen.every((v) => Math.abs(v - seen[0]) < 1e-6));
});

test('it goes along with one that walks, smoothly and without losing it', () => {
  const x = (s) => 0.2 + 0.06 * s;
  const track = t.trackFrom(every10(x), about);
  let [last, lastStep] = [null, null];
  for (let s = 0; s < 9.6; s += 1 / 30) {
    const at = middle(track, s);
    assert.ok(Math.abs(at - x(s)) < 0.12, `${s}: ${at}`);
    if (last !== null) {
      const step = at - last;
      assert.ok(step > -1e-6, 'never back');
      if (lastStep !== null) assert.ok(Math.abs(step - lastStep) < 0.002, `${s}: no jolt`);
      lastStep = step;
    }
    last = at;
  }
});

test('it stays inside the picture, and jumps only at a cut', () => {
  const told = [...every10((s) => (s < 5 ? 0.02 : 0.9)), { frame: 150, cut: true }];
  const track = t.trackFrom(told, about);
  assert.strictEqual(t.cameraAt(values(track), 1, WIDE, TALL).x, 0);
  assert.ok(middle(track, 149 / 30) < 0.2);
  const after = t.cameraAt(values(track), 150 / 30, WIDE, TALL);
  assert.ok(Math.abs(after.x + after.w - 1) < 1e-9);
  assert.ok(t.isTrack(track));
});

test('closer shows less, with the head of someone tall in it', () => {
  const track = t.trackFrom(
    every10(() => 0.5),
    about,
  );
  const at = t.cameraAt(values(track, { size: 200 }), 2, WIDE, TALL);
  assert.strictEqual(at.h, 0.5);
  assert.ok(at.y < 0.2 && at.y > 0.1, `the head is at 0.2, the view starts at ${at.y}`);
  assert.ok(middle(track, 2, { x: 50 }) > 0.6, 'moved by hand');
});

test('a pick is for its shot, and back only to an earlier pick in it', () => {
  const told = [...every10(() => 0.2), { frame: 100, cut: true }, { frame: 200, cut: true }];
  const track = t.trackFrom(told, about);
  assert.deepStrictEqual(plain(t.shotsOf(track)), [
    [0, 100],
    [100, 200],
    [200, 300],
  ]);
  assert.deepStrictEqual(plain(t.framesOfPick(track, 150)), [100, 200]);
  assert.strictEqual(t.framesOfPick(track, 300), null);
  const picked = t.trackWith(track, [look(150, 0.8), look(110, 0.7)], [100, 200], 150);
  assert.ok(t.isTrack(picked));
  assert.deepStrictEqual(plain(picked.looks.filter(([f]) => f >= 100 && f < 200).map(([f]) => f)), [110, 150]);
  assert.strictEqual(track.looks.length, 30, 'the old one is as it was');
  assert.deepStrictEqual(plain(t.framesOfPick(picked, 170)), [170, 200]);
  assert.deepStrictEqual(plain(t.framesOfPick(picked, 120)), [100, 200]);
});

const video = (width, height) => ({ kind: 'video', info: { video: { width, height } } });
const clip = (m, effects = [], track = 'V1') => ({ id: 1, m, track, effects });

test('a version in another shape reframes what does not fit, and nothing else', () => {
  const corner = t.makeEffect('transform', { scale: 30, x: 600 });
  const clips = [
    clip(video(1920, 1080)),
    clip(video(1080, 1920)),
    clip(video(1920, 1080), [corner], 'V2'),
    clip(video(1920, 1080), [], 'A1'),
  ];
  const { clips: made, reframed } = t.clipsRefitted(clips, WIDE, TALL);
  assert.deepStrictEqual(
    made.map((c) => !!t.findEffect(c, 'reframe')),
    [true, false, false, false],
  );
  assert.strictEqual(reframed[0], made[0]);
  assert.strictEqual(clips[0].effects.length, 0, 'the first version is as it was');
});

test('text and shapes keep their place and fit the new width', () => {
  const text = t.makeEffect('text', { x: 400, y: 300, wide: 1632, size: 100 });
  const whole = t.makeEffect('shape', { x: 0, y: 0, w: 1920, h: 1080 });
  const dot = { ...t.makeEffect('shape', { x: 960, w: 200, h: 200 }), keys: { x: [{ t: 0, v: 480, ease: 'linear' }] } };
  const made = t
    .clipsRefitted(
      [text, whole, dot].map((e) => clip(t.MADE_MEDIA, [e])),
      WIDE,
      TALL,
    )
    .clips.map((c) => plain(c.effects[0]));
  assert.deepStrictEqual([made[0].params.x, made[0].params.y, made[0].params.wide], [225, 533.3, 972]);
  assert.deepStrictEqual([made[1].params.w, made[1].params.h], [1080, 1920]);
  assert.deepStrictEqual([made[2].params.x, made[2].params.w, made[2].keys.x[0].v], [540, 200, 270]);
});

test('text stuck to a subject keeps its place beside it', () => {
  const text = t.makeEffect('text', { x: 100, y: -200, wide: 400, reel: 'r', stuckAt: { x: 0, y: -50, size: 0.1 } });
  const video = {
    ...clip({ kind: 'video', info: { video: { width: 1920, height: 1080 } } }),
    track: 'V1',
    followed: ['r'],
  };
  const { clips } = t.clipsRefitted([video, clip(t.MADE_MEDIA, [text])], WIDE, TALL);
  const { x, y, stuckAt } = clips[1].effects[0].params;
  const larger = 1920 / 1080; // the picture is this much larger when it fills the height
  assert.ok(Math.abs(x - stuckAt.x - 100 * larger) < 0.1);
  assert.ok(Math.abs(y - stuckAt.y + 150 * larger) < 0.1);
  assert.ok(Math.abs(stuckAt.size - 0.1 * larger ** 2) < 1e-6, 'for the picture that would fit the width');
});

test('what follows an outline is drawn before Reframe, and the rest after it', () => {
  const [blur, reframe, isolate, light] = ['blur', 'reframe', 'isolate', 'light'].map((type) => t.makeEffect(type));
  const order = (...effects) => plain(t.drawingOrder(effects)).map((e) => e.type);
  assert.deepStrictEqual(order(reframe, isolate, light), ['isolate', 'reframe', 'light']);
  assert.deepStrictEqual(order(blur, reframe), ['reframe', 'blur']);
  assert.deepStrictEqual(order(isolate, light), ['isolate', 'light']);
});
