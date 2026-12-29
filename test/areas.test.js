'use strict';
// Areas drawn on the picture (src/app/areas/): as text, their lines, changing them, moving
// from one to another, and tracing them.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const a = load(
  ['subject/picks.js', 'areas/loops.js', 'areas/trace.js'],
  [
    ...['readLoops', 'writeLoops', 'isLoops', 'loopCurves', 'pastEdges', 'loopsMiddle', 'nearestOnLoops'],
    ...['withPoint', 'withoutPoint', 'withPointOnLine', 'movedLoops', 'withDrawn', 'loopSize', 'mixAreas'],
    ...['pointsAlong', 'loopsAround'],
  ],
);
const SQUARE = '20 20, 60 20, 60 60, 20 60';
const near = (x, y, by) => Math.abs(x - y) <= by;

test('an area stays the same as text', () => {
  const text = `${SQUARE}; 10 10.25 r, 30 -5, 50 40 r`;
  assert.strictEqual(a.writeLoops(a.readLoops(text)), text);
  assert.deepStrictEqual(plain(a.readLoops('')), []);
});

test('text that is no area is refused', () => {
  for (const text of ['', SQUARE, `${SQUARE}; ${SQUARE}`]) assert.ok(a.isLoops(text), text);
  const bad = [null, 7, {}, '1 2', '1 2, 3 4', '1 2, 3 4, x 5', '1 2, 3 4, 5 1e9', `${SQUARE};`, `${SQUARE}, `];
  for (const text of bad) assert.ok(!a.isLoops(text), String(text));
  assert.ok(!a.isLoops(Array(6001).fill('1 1').join(', ')), 'too many points');
  assert.ok(!a.isLoops(Array(501).fill(SQUARE).join('; ')), 'too many loops');
  assert.ok(a.isLoops(Array(500).fill(SQUARE).join('; ')), 'as much as can be drawn');
});

test('round points bend the line, corners do not', () => {
  const [square] = a.readLoops(SQUARE);
  const [from, pull] = a.loopCurves(square, 1)[0];
  assert.deepStrictEqual(plain(from), plain(pull));
  // Four round points make nearly a circle.
  const [round] = a.readLoops('50 20 r, 80 50 r, 50 80 r, 20 50 r');
  const [p, q, r, s] = a.loopCurves(round, 1)[0];
  const middle = [0, 1].map((i) => (p[i] + 3 * q[i] + 3 * r[i] + s[i]) / 8);
  assert.ok(near(Math.hypot(middle[0] - 50, middle[1] - 50), 30, 1.5));
});

test('an area along the edge of the picture goes on beyond it, with its line unchanged', () => {
  const [sky] = a.readLoops('0 0, 100 0, 100 40, 0 50');
  const far = plain(a.pastEdges(sky)).map((p) => [p.x, p.y]);
  assert.ok(far.some(([x, y]) => x < -50 && y < -50) && far.some(([x, y]) => x > 150 && y < -50));
  const at = far.findIndex(([x, y]) => x === 100 && y === 40);
  assert.deepStrictEqual(far[(at + 1) % far.length], [0, 50]);
  const [inside] = a.readLoops(SQUARE);
  assert.deepStrictEqual(plain(a.pastEdges(inside)), plain(inside));
});

test('points are added on the line, moved and taken away', () => {
  const area = a.readLoops(SQUARE);
  const place = a.nearestOnLoops(area, [41, 18], 1);
  assert.deepStrictEqual([place.loop, place.after], [0, 0]);
  const more = a.withPointOnLine(area, place, 1);
  assert.strictEqual(more[0].length, 5);
  assert.ok(near(more[0][1].x, 41, 2) && near(more[0][1].y, 20, 0.01) && !more[0][1].round);
  const moved = a.withPoint(more, { loop: 0, point: 1 }, { x: 40, y: 5 });
  assert.strictEqual(a.writeLoops(moved), '20 20, 40 5, 60 20, 60 60, 20 60');
  assert.strictEqual(a.writeLoops(a.withoutPoint(moved, { loop: 0, point: 1 })), SQUARE);
  assert.strictEqual(a.writeLoops(area), SQUARE, 'the first one is untouched');
  const three = a.readLoops('1 1, 9 1, 9 9');
  assert.strictEqual(a.withoutPoint(three, { loop: 0, point: 0 }).length, 0, 'two points hold nothing');
  assert.deepStrictEqual(plain(a.loopsMiddle(a.movedLoops(area, [5, -10]))), [45, 30]);
});

test('loops drawn by hand all run the same way', () => {
  const [square] = a.readLoops(SQUARE);
  for (const loop of [square, [...square].reverse()]) assert.ok(a.loopSize(a.withDrawn([], loop)[0]) > 0);
});

test('keyframes move an area point by point', () => {
  const to = '40 20, 80 20, 80 60, 40 60';
  assert.strictEqual(a.mixAreas(SQUARE, to, 0.5), '30 20, 70 20, 70 60, 30 60');
  assert.strictEqual(a.mixAreas(SQUARE, to, 0), SQUARE);
  // The same square begun at another corner does not twist on the way.
  assert.strictEqual(a.mixAreas(SQUARE, '80 20, 80 60, 40 60, 40 20', 0.5), '30 20, 70 20, 70 60, 30 60');
  assert.strictEqual(a.mixAreas(SQUARE, `${to}; ${SQUARE}`, 0.5), SQUARE, 'no way from one loop to two');
});

test('an area with very many points moves too, without a wait', () => {
  const ring = (x) =>
    Array.from({ length: 6000 }, (_, i) => {
      const turn = (i / 6000) * 2 * Math.PI;
      return { x: x + 20 * Math.cos(turn), y: 50 + 20 * Math.sin(turn), round: false };
    });
  const [from, to] = [ring(30), ring(70)].map((loop) => a.writeLoops([loop]));
  const began = performance.now();
  const [half] = a.readLoops(a.mixAreas(from, to, 0.5));
  assert.ok(performance.now() - began < 1000);
  assert.ok(half.every((p) => near(Math.hypot(p.x - 50, p.y - 50), 20, 0.05)));
});

test('areas with other numbers of points change evenly too', () => {
  const half = a.readLoops(a.mixAreas(SQUARE, '20 20, 100 20, 100 100, 60 100, 20 100', 0.5));
  assert.ok(near(a.loopSize(half[0]), 60 * 60, 80));
});

const circle = (n, radius, by = () => 0) =>
  Array.from({ length: n }, (_, i) => {
    const turn = (i / n) * 2 * Math.PI;
    return [50 + (radius + by(i)) * Math.cos(turn), 50 + (radius + by(i)) * Math.sin(turn)];
  });

test('a line drawn freely becomes a few round points, and keeps its corners', () => {
  const ring = a.pointsAlong(circle(300, 30), 1, true);
  assert.ok(ring.length >= 6 && ring.length < 30, `${ring.length} points`);
  assert.ok(ring.every((p) => p.round));
  const side = (from, to) => Array.from({ length: 40 }, (_, i) => from.map((v, d) => v + ((to[d] - v) * i) / 40));
  const corners = [
    [20, 20],
    [80, 20],
    [80, 80],
    [20, 80],
  ];
  const square = a.pointsAlong(
    corners.flatMap((p, i) => side(p, corners[(i + 1) % 4])),
    1,
    true,
  );
  assert.strictEqual(square.length, 4);
  assert.ok(square.every((p) => !p.round));
});

// An outline as picking a subject gives it: `far(x, y)` is how many cells inside a place is.
const SIDE = 256;
const outline = (far) =>
  Uint8Array.from({ length: SIDE * SIDE }, (_, i) =>
    Math.max(0, Math.min(15, Math.round(7.5 + 4 * far((i % SIDE) + 0.5, Math.floor(i / SIDE) + 0.5)))),
  );
const disc = (x, y, r) => (px, py) => r - Math.hypot(px - x, py - y);
const same = (p) => p;

test('the wand goes closely around what was picked', () => {
  const [loop, ...rest] = a.loopsAround(outline(disc(128, 128, 64)), same, 1);
  assert.strictEqual(rest.length, 0);
  assert.ok(loop.length < 30 && loop.every((p) => p.round), `${loop.length} points`);
  for (const p of loop) assert.ok(near(Math.hypot(p.x - 50, p.y - 50), 25, 0.3));
  assert.ok(a.loopSize(loop) > 0, 'it runs the way drawn ones do');
});

test('the wand keeps holes and pieces, and leaves crumbs out', () => {
  const [big, hole, other, crumb] = [disc(90, 128, 60), disc(90, 128, 25), disc(210, 60, 20), disc(210, 200, 2)];
  const all = outline((x, y) => Math.max(Math.min(big(x, y), -hole(x, y)), other(x, y), crumb(x, y)));
  const sizes = a.loopsAround(all, same, 1).map((loop) => Math.sign(a.loopSize(loop)));
  assert.deepStrictEqual(plain(sizes), [1, -1, 1]);
});

test('the wand closes around what goes on beyond the picture', () => {
  const [loop] = a.loopsAround(
    outline((x, y) => 100 - y),
    same,
    1,
  );
  assert.ok(near(a.loopSize(loop), 100 * (100 / 2.56), 60));
  assert.ok(loop.some((p) => p.x < 0.5 && p.y < 0.5));
  assert.strictEqual(a.loopsAround(new Uint8Array(SIDE * SIDE), same, 1).length, 0);
});
