'use strict';
// Balancing and matching colors (src/app/color/match-sums.js).
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const m = load(
  ['color/scope-sums.js', 'color/match-sums.js'],
  ['wheelsColor', 'pickPixels', 'pictureFeel', 'feelApart', 'matchWheels', 'balanceWheels', 'FIT_KEYS'],
);
const none = Object.fromEntries([...m.FIT_KEYS].map((k) => [k, 0]));

// A made-up scene: a grey ramp with some skin, sky and leaves in it.
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const scene = Array.from({ length: 700 }, (_, i) => {
  const light = 0.06 + 0.86 * random();
  const tint = [
    [1, 1, 1],
    [1, 1, 1],
    [1.15, 0.95, 0.8],
    [0.8, 0.98, 1.2],
    [0.85, 1.08, 0.7],
  ][i % 5];
  return tint.map((v) => Math.min(1, v * light));
});
const asPicture = (pixels) => Uint8ClampedArray.from(pixels.flatMap((c) => [...c.map((v) => v * 255), 255]));
const seen = (p) => m.pickPixels([asPicture(scene.map((c) => m.wheelsColor(c, { ...none, ...p })))]);
const apart = (a, b) => m.feelApart(m.pictureFeel(a), m.pictureFeel(b));
const fixed = (pixels, p) => pixels.map((c) => m.wheelsColor(c, p));

test('settings at rest leave a color alone', () => {
  const c = [0.2, 0.5, 0.7];
  m.wheelsColor(c, none).forEach((v, i) => assert.ok(Math.abs(v - c[i]) < 1e-9));
});

test('a clip shot too dark, warm and pale is matched to its neighbour', () => {
  const other = seen({});
  for (const off of [
    { alL: -45, mdX: -40, mdY: 15, saturation: -30 },
    { alL: 25, hlX: 45, shY: -35 },
    { mdL: -50, saturation: 40 },
  ]) {
    const wrong = seen(off);
    const better = fixed(wrong, m.matchWheels(wrong, other));
    assert.ok(apart(better, other) < apart(wrong, other) / 12, `${apart(wrong, other)} to ${apart(better, other)}`);
  }
});

test('a clip that already matches is left as good as alone', () => {
  const p = m.matchWheels(seen({}), seen({}));
  for (const k of m.FIT_KEYS) assert.ok(Math.abs(p[k]) <= 2, `${k} ${p[k]}`);
});

test('balancing makes greys grey and spreads the light', () => {
  const wrong = seen({ alL: -40, mdX: -45, mdY: 20, shX: -30, hlX: -40 });
  const better = fixed(wrong, m.balanceWheels(wrong));
  const tint = (pixels) => m.pictureFeel(pixels).colors.reduce((sum, c) => sum + Math.hypot(...c), 0);
  assert.ok(tint(better) < tint(wrong) * 0.8, `${tint(wrong)} to ${tint(better)}`);
  assert.ok(m.pictureFeel(better).lights[4] > 0.82);
});

test('what lies around a picture is not counted', () => {
  const px = Uint8ClampedArray.from([0, 0, 0, 255, 9, 9, 9, 0, 200, 100, 50, 255]);
  assert.strictEqual(m.pickPixels([px]).length, 1);
});
