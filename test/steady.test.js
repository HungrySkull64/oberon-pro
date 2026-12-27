'use strict';
// The Steady effect's sums (src/app/steady/): how the camera moved, the way it should have
// gone, and what goes along with the steadied picture.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const effectFiles = require('./effect-files');

const t = load(
  [...effectFiles, 'viewer/on-picture.js', 'project/settings.js'],
  [
    ...['motionFrom', 'motionShots', 'motionEnd', 'motionOwner', 'framesToSteady', 'isMotion', 'steadyAt'],
    ...['steadyZoom', 'steadiedPlace', 'steadiedTrack', 'steadiedPath', 'steadyOn', 'steadyValues'],
    ...['makeEffect', 'drawingOrder', 'clampParam', 'effectParam'],
  ],
  { project: { w: 1920, h: 1080 }, EXPORT_RATES: {} },
);

const VIDEO = { name: 'walk.mp4', kind: 'video', info: { duration: 10 } };
const about = { of: t.motionOwner(VIDEO), rate: [30, 1], shape: [1920, 1080], first: 0, end: 300 };
// A motion whose picture is at way(i) in frame i: { x, y, turn, grow }. `cut`: a frame.
function motionOf(way, { count = 300, cut, first = 0 } = {}) {
  const place = (i) => ({ x: 0, y: 0, turn: 0, grow: 0, ...way(i) });
  const told = Array.from({ length: count }, (_, i) => {
    const [a, b] = [place(Math.max(0, i - 1)), place(i)];
    if (i === cut) return [0, 0, 0, 0, 1];
    // Each step turns around the picture's middle, wherever that is by then.
    const [c, s] = [Math.cos(b.turn - a.turn), Math.sin(b.turn - a.turn)];
    const moved = [b.x - (c * a.x - s * a.y), b.y - (s * a.x + c * a.y)];
    return [...moved, b.turn - a.turn, b.grow - a.grow, 0];
  });
  return t.motionFrom([told.flat()], { ...about, first });
}
const values = (motion, more) => ({ motion, how: 'smooth', strength: 60, most: 15, ...more });
const shaking = (i) => ({
  x: 0.01 * Math.sin(i * 1.3) + 0.002 * i,
  y: 0.012 * Math.sin(i * 0.9),
  turn: 0.01 * Math.sin(i * 0.7),
});

// Where something that stands still in the world is on the steadied picture in frame i.
function shownAt(motion, way, i, more) {
  const { x = 0, y = 0, turn = 0 } = way(i);
  const [wx, wy] = [0.1, 0.2]; // from the picture's middle, in heights
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const at = [0.5 + (c * wx - s * wy + x) / (16 / 9), 0.5 + s * wx + c * wy + y];
  return t.steadiedPlace(t.steadyAt(values(motion, more), (i + 0.5) / 30), at);
}
// How much a list trembles: the change of its change.
const trembles = (list) =>
  Math.max(...list.slice(2).map((p, i) => Math.hypot(...[0, 1].map((k) => p[k] - 2 * list[i + 1][k] + list[i][k]))));
const frames = (from, to) => Array.from({ length: to - from }, (_, i) => from + i);

test('the shaking goes and the pan stays', () => {
  const motion = motionOf(shaking);
  const filmed = frames(30, 270).map((i) => shownAt(motion, shaking, i, { strength: 0 }));
  const shown = frames(30, 270).map((i) => shownAt(motion, shaking, i));
  assert.ok(trembles(shown) < trembles(filmed) / 40, `${trembles(shown)} of ${trembles(filmed)}`);
  assert.ok(Math.abs(shown.at(-1)[0] - shown[0][0] - (0.002 * 239) / (16 / 9)) < 0.05);
});

test('a camera that holds still keeps everything in its place', () => {
  const way = (i) => ({ x: 0.01 * Math.sin(i / 20), y: 0.01 * Math.cos(i / 7) });
  const motion = motionOf(way);
  const shown = frames(0, 300).map((i) => shownAt(motion, way, i, { how: 'still' }));
  for (const [x, y] of shown) assert.ok(Math.hypot(x - shown[0][0], y - shown[0][1]) < 1e-3);
});

// Do all corners of the frame lie on the picture? They do if no edge of it is in sight.
function covers(at) {
  const [cos, sin] = [Math.cos(at.turn), Math.sin(at.turn)];
  return [-0.5, 0.5].every((cx) =>
    [-0.5, 0.5].every((cy) => {
      const [x, y] = [cx * at.shape - at.x, cy - at.y];
      const back = [(cos * x + sin * y) / at.zoom, (cos * y - sin * x) / at.zoom];
      return Math.abs(back[0]) <= at.shape / 2 + 1e-9 && Math.abs(back[1]) <= 0.5 + 1e-9;
    }),
  );
}

test('no edge ever shows, however little it may zoom in', () => {
  const wild = (i) => ({
    x: 0.08 * Math.sin(i / 9) + (i > 150 ? 0.5 : 0),
    y: 0.05 * Math.sin(i * 1.1),
    turn: 0.05 * Math.sin(i / 5),
    grow: 0.03 * Math.sin(i / 11),
  });
  const motion = motionOf(wild);
  for (const how of ['smooth', 'still'])
    for (const most of [0, 3, 15, 50]) {
      const p = values(motion, { how, most });
      assert.ok(t.steadyZoom({ params: p }) <= 1 + most / 100 + 1e-9);
      for (const i of frames(0, 300)) assert.ok(covers(t.steadyAt(p, (i + 0.5) / 30)), `${how} ${most} frame ${i}`);
    }
});

test('it zooms in no more than it has to, and with no strength not at all', () => {
  const motion = motionOf((i) => ({ y: 0.01 * Math.sin(i) }));
  const zoom = t.steadyZoom({ params: values(motion) });
  assert.ok(zoom > 1.015 && zoom < 1.025, `${zoom}`);
  assert.strictEqual(t.steadyZoom({ params: values(motion, { strength: 0 }) }), 1);
  assert.strictEqual(t.steadyZoom({ params: values(motionOf(() => ({}))) }), 1);
});

test('shots are steadied apart from each other', () => {
  const motion = motionOf((i) => (i < 100 ? {} : { y: 0.01 * Math.sin(i) }), { cut: 100 });
  assert.deepStrictEqual(plain(t.motionShots(motion)), [
    [0, 100],
    [100, 300],
  ]);
  assert.strictEqual(t.steadyAt(values(motion), 3).zoom, 1);
  assert.ok(t.steadyAt(values(motion), 5).zoom > 1.01);
});

test('frames count from where it was looked at, and the ends hold', () => {
  const motion = motionOf(shaking, { first: 60 });
  assert.strictEqual(t.motionEnd(motion), 360);
  const same = motionOf(shaking);
  const at = (m, time) => plain(t.steadyAt(values(m), time));
  assert.deepStrictEqual(at(motion, 2 + 1.01), at(same, 1.01));
  assert.deepStrictEqual(at(motion, 0), at(same, 0));
  assert.deepStrictEqual(at(motion, 99), at(same, 9.99));
});

test('a little more than the clip is looked at, but not past the video', () => {
  assert.deepStrictEqual(plain(t.framesToSteady([90, 120], 30, 10)), [30, 180]);
  assert.deepStrictEqual(plain(t.framesToSteady([0, 300], 30, 10)), [0, 300]);
});

test('a damaged motion, or one of another video, does nothing', () => {
  const good = motionOf(shaking);
  for (const bad of [null, 'x', {}, { ...good, steps: [1, 2, 3] }, { ...good, rate: [0, 1] }, { ...good, cuts: 1 }]) {
    assert.ok(!t.isMotion(bad));
    assert.strictEqual(t.steadyAt(values(bad), 1), null);
  }
  const clip = (m) => ({ m, effects: [t.makeEffect('steady', { motion: good })] });
  assert.ok(t.steadyOn(clip(VIDEO), 1));
  assert.strictEqual(t.steadyOn(clip({ ...VIDEO, name: 'other.mp4' }), 1), null);
  assert.strictEqual(t.steadyOn({ m: VIDEO, effects: [] }, 1), null);
});

test('a video of another shape than the project stays in its own part of the frame', () => {
  const motion = { ...motionOf(shaking), shape: [1080, 1920] };
  const { uPart, uShape } = t.steadyValues(values(motion), 1);
  assert.strictEqual(uShape, 1080 / 1920);
  assert.ok(Math.abs(uPart[0] - (9 / 16) ** 2) < 1e-9 && uPart[1] === 1);
});

test('what follows a subject goes along with the steadied picture', () => {
  const motion = motionOf(shaking);
  const p = values(motion);
  const seen = (i) => {
    const { x, y } = shaking(i);
    return [0.5 + x / (16 / 9), 0.5 + y];
  };
  const track = {
    ...{ rate: [30, 1], first: 0, end: 300, cuts: [], picked: [] },
    looks: frames(0, 100).map((i) => [i, 0.4, 0.4, 0.6, 0.6, seen(i)[0]]),
  };
  const steadied = t.steadiedTrack(track, p);
  assert.strictEqual(t.steadiedTrack(track, p), steadied); // worked out once
  assert.strictEqual(t.steadiedTrack(track, null), track);
  assert.strictEqual(t.steadiedTrack(null, p), null);
  const reel = { first: 0, rate: [30, 1] };
  const path = frames(0, 300).map((i) => ({ x: seen(i)[0], y: seen(i)[1], size: 0.1, box: [0, 0, 1, 1] }));
  const places = t.steadiedPath(path, reel, p).map(({ x, y }) => [x, y]);
  assert.ok(trembles(plain(places)) < trembles(path.map(({ x, y }) => [x, y])) / 20);
  assert.strictEqual(t.steadiedPath(path, reel, null), path);
});

test('it is drawn after what goes by outlines, and before Reframe', () => {
  const order = (...types) => plain(t.drawingOrder(types.map((type) => t.makeEffect(type))).map((e) => e.type));
  assert.deepStrictEqual(order('steady', 'isolate', 'blur'), ['isolate', 'steady', 'blur']);
  assert.deepStrictEqual(order('reframe', 'steady', 'blur', 'cover'), ['blur', 'cover', 'steady', 'reframe']);
  assert.deepStrictEqual(order('blur', 'steady'), ['steady', 'blur']);
});
