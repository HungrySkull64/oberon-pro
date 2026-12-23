'use strict';
// Checks where the playhead goes for the keyframes of a clip, and what dragging one
// changes (src/app/fx/key-times.js), on clips played in every way.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const files = require('./effect-files');

const names = [
  ...['timeInLane', 'timeOfKey', 'onKeyframe', 'draggedKey', 'withKeysAt', 'withKey', 'makeEffect', 'effectParam'],
  ...['pictureTime', 'clipEnd', 'keysOf', 'alongClip'],
];
const app = load([...files, 'fx/key-times.js'], names, { project: { fps: 30 } });
const near = (a, b, off = 1e-6) => assert.ok(Math.abs(a - b) < off, `${a} should be ${b}`);
const FRAME = 1 / 30;
const ways = {
  plain: {},
  trimmed: { in: 2, out: 8 },
  fast: { speed: 1.7 },
  slow: { speed: 0.3 },
  back: { back: true },
};
const clip = (way) => ({ start: 4, in: 0, out: 10, effects: [], ...ways[way] });

test('a place in a lane is a frame inside the clip', () => {
  for (const way of Object.keys(ways)) {
    const c = clip(way);
    for (const along of [-1, 0, 0.1, 0.5, 0.999, 1, 3]) {
      const t = app.timeInLane(c, along, [], 0);
      assert.ok(t >= c.start && t <= app.clipEnd(c) - FRAME + 1e-9, `${way} ${along}`);
      if (along > 0 && along < 0.99) near(app.alongClip(c, app.pictureTime(c, t)), along, 0.02);
    }
  }
});

test('the mouse catches on a keyframe near it, and only then', () => {
  const c = clip('plain');
  near(app.timeInLane(c, 0.52, [2, 5], 0.03), 9);
  near(app.timeInLane(c, 0.52, [2, 5], 0.01), 9.2);
});

test('going to a keyframe finds that one, also between frames', () => {
  for (const way of Object.keys(ways)) {
    const c = clip(way);
    for (const t of [3, 4.0123, 5.49]) {
      const e = app.makeEffect('blur');
      c.effects = app.withKey([e], e.id, 'radius', t, 5);
      assert.strictEqual(app.onKeyframe(c, app.pictureTime(c, app.timeOfKey(c, t))), t, `${way} ${t}`);
      assert.strictEqual(app.onKeyframe(c, t + 0.5), t + 0.5);
    }
  }
});

test('a dragged keyframe stays between its neighbours and within its control', () => {
  const c = clip('plain');
  const e = app.makeEffect('blur');
  const p = app.effectParam('blur', 'radius');
  for (const t of [2, 5, 8]) c.effects = app.withKey(c.effects.length ? c.effects : [e], e.id, 'radius', t, 100);
  const key = app.keysOf(c.effects[0], 'radius')[1];
  const lane = { id: e.id, key, effects: c.effects, range: [0, 200], width: 100, height: 50 };
  const drag = (x, y, shift = false) => plain(app.draggedKey(c, p, { ...lane, x, y, shift }));
  near(drag(10, 0).t, 6);
  near(drag(90, 0).t, 8 - FRAME);
  near(drag(-90, 0).t, 2 + FRAME);
  assert.strictEqual(drag(0, -500).v, 200);
  assert.strictEqual(drag(0, 500).v, 0);
  assert.deepStrictEqual(Object.keys(drag(20, 10, true)), ['t']);
  assert.deepStrictEqual(Object.keys(drag(10, 20, true)), ['v']);
});

test('controls keyframed together are moved and removed together', () => {
  const e = app.makeEffect('wheels');
  const params = ['shX', 'shY'].map((key) => app.effectParam('wheels', key));
  let effects = [e];
  for (const t of [1, 2]) for (const p of params) effects = app.withKey(effects, e.id, p.key, t, 10 * t);
  const times = (list) => params.map((p) => app.keysOf(list[0], p.key).map((k) => k.t));
  const moved = app.withKeysAt(effects, e.id, params, 2, (k) => ({ ...k, t: 3 }));
  assert.deepStrictEqual(plain(times(moved)), [
    [1, 3],
    [1, 3],
  ]);
  assert.deepStrictEqual(plain(times(app.withKeysAt(effects, e.id, params, 2))), [[1], [1]]);
});
