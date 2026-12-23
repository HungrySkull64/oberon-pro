'use strict';
// Which colors are meant by a few pixels pointed at (src/app/color/picked.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const { colorParts, pickedRange } = load('color/picked.js', ['colorParts', 'pickedRange']);
const near = (rgb, by, n = 100) =>
  Array.from({ length: n }, (_, i) => rgb.map((v, ch) => v + (((i * (ch + 3)) % 7) / 3 - 1) * by));
const picks = (range, rgb) => {
  const p = colorParts(...rgb);
  const gap = Math.abs(((p.hue - range.hue + 540) % 360) - 180);
  return (
    gap <= range.hueW / 2 &&
    p.strength >= range.satLo &&
    p.strength <= range.satHi &&
    p.light >= range.lightLo &&
    p.light <= range.lightHi
  );
};

test('hue, strength and light of a color', () => {
  assert.deepStrictEqual(plain(colorParts(255, 0, 0)), { hue: 0, strength: 100, light: 21.26, sure: 1 });
  assert.strictEqual(Math.round(colorParts(0, 128, 128).hue), 180);
  assert.strictEqual(colorParts(90, 90, 90).strength, 0);
});

test('skin is picked, and sky and grass are not', () => {
  const skin = pickedRange(near([214, 160, 130], 8));
  assert.ok(picks(skin, [214, 160, 130]) && picks(skin, [190, 138, 110]));
  for (const other of [
    [110, 160, 220],
    [80, 140, 60],
    [128, 128, 128],
  ])
    assert.ok(!picks(skin, other), other.join());
});

test('reds either side of the start of the ring are one color', () => {
  const red = pickedRange([...near([200, 30, 45], 4), ...near([200, 45, 30], 4)]);
  assert.ok(red.hue < 10 || red.hue > 350, `hue ${red.hue}`);
  assert.ok(red.hueW < 60, `width ${red.hueW}`);
});

test('grey is picked by its brightness, whatever its hue', () => {
  const grey = pickedRange(near([120, 121, 120], 1));
  assert.strictEqual(grey.hueW, 360);
  assert.ok(picks(grey, [118, 118, 120]) && !picks(grey, [230, 230, 230]) && !picks(grey, [200, 40, 40]));
});

test('a few stray pixels do not widen the pick', () => {
  const clean = pickedRange(near([70, 120, 210], 5));
  const specked = pickedRange([...near([70, 120, 210], 5), [250, 250, 250], [255, 0, 0]]);
  assert.ok(Math.abs(clean.hueW - specked.hueW) <= 6 && Math.abs(clean.lightHi - specked.lightHi) <= 4);
});
