'use strict';
// Grading: curves, look files and the scopes' sums (src/app/color/).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const files = require('./effect-files');

const color = load(
  [...files, 'color/scope-sums.js'],
  [
    ...['readCurve', 'writeCurve', 'curveLine', 'mixCurves', 'withCurvePoint', 'movedCurvePoint'],
    ...['withoutCurvePoint', 'toneTable', 'ringTable', 'readCube', 'isLut', 'lutTable', 'PLAIN_TONE'],
    ...['waveCounts', 'colorPlace', 'colorCounts', 'spreadCounts', 'lightVerdict', 'brightness'],
    ...['makeEffect', 'withKey', 'paramsAt', 'EFFECT_BY_TYPE'],
  ],
  { btoa, atob },
);
const close = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const steps = Array.from({ length: 101 }, (_, i) => i);

test('a curve goes through its points without swinging past them', () => {
  const text = '0 0, 20 60, 40 60, 80 70, 100 100';
  const line = color.curveLine(text);
  for (const [x, y] of color.readCurve(text)) close(line(x), y);
  for (const x of steps.slice(1)) assert.ok(line(x) >= line(x - 1) - 1e-9, `falls at ${x}`);
  for (const x of steps) close(color.curveLine(color.PLAIN_TONE)(x), x);
  assert.strictEqual(color.writeCurve(color.readCurve(text)), text);
});

test('a ring curve meets itself, and does nothing without points', () => {
  const line = color.curveLine('10 80, 90 30', true);
  close(line(0), line(100));
  close(color.curveLine('', true)(33), 50);
  assert.deepStrictEqual(plain(color.ringTable({ hue: '', sat: '', light: '' }).data().slice(0, 4)), {
    0: 0,
    1: 0,
    2: 0,
    3: 1,
  });
});

test('adding, moving and taking away points', () => {
  const start = color.readCurve(color.PLAIN_TONE);
  const { points, at } = color.withCurvePoint(start, [50, 70]);
  assert.deepStrictEqual(plain([points, at]), [
    [
      [0, 0],
      [50, 70],
      [100, 100],
    ],
    1,
  ]);
  assert.deepStrictEqual(plain(color.movedCurvePoint(points, 1, [140, 120])[1]), [99, 100], 'not past its neighbour');
  assert.strictEqual(color.withoutCurvePoint(points, 1).length, 2);
  assert.strictEqual(color.withoutCurvePoint(start, 1).length, 2, 'the ends stay');
  // On a ring the colors further away stay as they are.
  const ring = color.withCurvePoint([], [2, 90], true, () => 50);
  const line = color.curveLine(color.writeCurve(ring.points), true);
  close(line(2), 90);
  for (const x of [11, 50, 93]) close(line(x), 50);
});

test('curves can be keyframed', () => {
  const e = color.makeEffect('curves');
  let list = color.withKey([e], e.id, 'all', 0, '0 0, 100 100');
  list = color.withKey(list, e.id, 'all', 2, '0 20, 50 90, 100 100');
  const half = color.curveLine(color.paramsAt(list[0], 1).all);
  close(half(0), 10, 0.1);
  close(half(50), 70, 0.1);
});

test('a table holds the curve for all and then each color', () => {
  const { size, data } = color.toneTable({
    all: '0 0, 100 50',
    red: '0 100, 100 0',
    green: color.PLAIN_TONE,
    blue: '0 0, 100 0',
  });
  const last = plain([...data().slice(-4)]);
  assert.deepStrictEqual(
    [plain(size), last],
    [
      [256, 1, 1],
      [0.5, 0.5, 0, 1],
    ],
  );
});

// A look of n entries each way that swaps red and blue.
const cube = (n, top = '', at = (v) => v) => {
  const rows = [];
  for (let b = 0; b < n; b++)
    for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) rows.push([b, g, r].map((v) => at(v / (n - 1))).join(' '));
  return `TITLE "Swap"\r\n# made up\r\n${top}\nLUT_3D_SIZE ${n}\n${rows.join('\n')}\n`;
};

const readCube = (text, name) => color.readCube(Buffer.from(text), name);

test('a .cube file is read, red first', async () => {
  const lut = await readCube(cube(3), 'Swap');
  assert.ok(color.isLut(lut));
  const { size, data } = color.lutTable(lut);
  assert.deepStrictEqual(plain(size), [3, 3, 3]);
  assert.deepStrictEqual([...data().slice(8, 12)], [0, 0, 1, 1], 'full red became blue');
  assert.strictEqual((await readCube(cube(3), 'Again')).id, lut.id, 'the same look is known by its colors');
});

test('a look made for another range, and one per channel', async () => {
  const twice = cube(5, 'DOMAIN_MIN 0 0 0\nDOMAIN_MAX 2 2 2', (v) => v * 2);
  const wide = color.lutTable(await readCube(twice, 'Wide')).data();
  // Input 1 is halfway along its range, where it gives 1: the same as a plain swap.
  close(wide[4 * 4 + 2], 1, 1e-4);
  close(wide[2 * 4 + 2], 0.5, 1e-4);
  const one = color.lutTable(await readCube('LUT_1D_SIZE 3\n0 0 0\n.2 .5 .9\n1 1 1', 'One'));
  assert.deepStrictEqual(plain(one.size), [3, 1, 1]);
  close(one.data()[6], 0.9, 1e-4);
});

test('files that are no look, or damaged, are refused in plain words', async () => {
  await assert.rejects(readCube('hello', 'x'), /isn't a \.cube/);
  await assert.rejects(readCube(cube(3).split('\n').slice(0, -4).join('\n'), 'x'), /missing/);
  await assert.rejects(readCube('LUT_1D_SIZE 2\n0 0 0\n1 x 1', 'x'), /no sense/);
  for (const bad of [null, {}, { id: 'a', name: 'b', text: '', size: [2, 2, 2] }]) assert.ok(!color.isLut(bad));
});

// ---------- Scopes ----------

const picture = (...colors) => Uint8ClampedArray.from(colors.flatMap((c) => [...c, 255]));

test('the light scope puts dark at the bottom and keeps left and right', () => {
  const px = picture([0, 0, 0], [255, 255, 255]);
  assert.deepStrictEqual([...color.waveCounts(px, 2, 2, 2, color.brightness)], [0, 1, 1, 0]);
});

test('greys lie in the middle of the color scope, and colors toward their side', () => {
  for (const v of color.colorPlace(90, 90, 90)) close(v, 0);
  assert.ok(color.colorPlace(255, 0, 0)[1] > 0.45 && color.colorPlace(0, 0, 255)[0] > 0.45);
  const counts = color.colorCounts(picture([90, 90, 90], [90, 90, 90]), 10);
  assert.strictEqual(counts[5 * 10 + 5], 2);
});

test('light lost at either end is pointed out', () => {
  const grey = (v) => [v, v, v];
  const many = (n, v) => Array.from({ length: n }, () => grey(v));
  const say = (...parts) => color.lightVerdict(picture(...parts.flat()));
  assert.match(say(many(90, 100), many(10, 255)), /^10% is pure white/);
  assert.match(say(many(80, 200), many(20, 0)), /^20% is pure black/);
  assert.match(say(many(5, 40), many(5, 200)), /^Good/);
  assert.match(say(many(9, 90), many(1, 100)), /^Dark/);
  assert.match(say(many(9, 120), many(1, 200)), /^Washed out/);
  assert.strictEqual(say(many(4, 0)), 'All black');
});
