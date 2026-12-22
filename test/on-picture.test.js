'use strict';
// Sums about pictures in the preview's frame (src/app/viewer/on-picture.js).
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

// The page's own way of finding a place on a moved picture comes from the spots.
const stub = { append() {}, addEventListener() {}, hidden: false };
const { fittedPart, fillingSize, onPicture, safeMargins } = load(
  ['fx/spots.js', 'viewer/on-picture.js'],
  ['fittedPart', 'fillingSize', 'onPicture', 'safeMargins'],
  {
    $: () => stub,
    make: () => stub,
    ResizeObserver: class {
      observe() {}
    },
  },
);

const wide = { w: 1920, h: 1080 };
const tall = { w: 1080, h: 1920 };
const still = { x: 0, y: 0, scale: 100, rotation: 0 };

test('a picture of the same shape already fills the frame', () => {
  assert.strictEqual(fillingSize(wide, { w: 1280, h: 720 }), 100);
});

test('a wide clip is enlarged until it covers a vertical frame', () => {
  const size = fillingSize(wide, tall);
  const part = fittedPart(wide, tall);
  assert.ok((part.h * size) / 100 >= 1 && size < 317);
});

test('the mouse is on the picture, not on the black around it', () => {
  assert.ok(onPicture(still, wide, tall, [0.5, 0.5]));
  assert.ok(!onPicture(still, wide, tall, [0.5, 0.1]));
  assert.ok(onPicture({ ...still, scale: 320 }, wide, tall, [0.5, 0.1]));
  assert.ok(onPicture({ ...still, y: -768 }, wide, tall, [0.5, 0.1]));
  assert.ok(onPicture({ ...still, rotation: 90 }, wide, tall, [0.5, 0.25]));
});

test('the safe area leaves more room where phone apps put their buttons', () => {
  const m = safeMargins(tall);
  assert.ok(m.bottom > m.top && m.right > m.left);
  assert.strictEqual(safeMargins(wide).bottom, safeMargins(wide).top);
});
