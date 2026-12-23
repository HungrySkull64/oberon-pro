'use strict';
// How big the preview's pictures are for each quality.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const fresh = () => load('viewer/preview-size.js', ['quality', 'previewSize', 'previewLayerSize']);

test('automatic follows the room on screen, but plays at 720', () => {
  const { quality } = fresh();
  assert.deepStrictEqual([quality.still(), quality.playing(), quality.dragging()], [720, 720, 1280]);
  quality.shown = 1100;
  assert.deepStrictEqual([quality.still(), quality.playing(), quality.dragging()], [1080, 720, 1280]);
});

test('a chosen quality holds for everything, or half of it while playing', () => {
  const { quality } = fresh();
  quality.level = 1080;
  assert.deepStrictEqual([quality.still(), quality.playing()], [1080, 1080]);
  quality.lighter = true;
  assert.strictEqual(quality.playing(), 540);
  quality.level = 360;
  assert.deepStrictEqual([quality.still(), quality.playing(), quality.dragging()], [360, 360, 640]);
});

test('pictures keep their shape, have even sides and are never enlarged', () => {
  const { previewSize } = fresh();
  assert.deepStrictEqual(plain(previewSize(1920, 1080, 720)), { w: 1280, h: 720 });
  assert.deepStrictEqual(plain(previewSize(1080, 1920, 720)), { w: 406, h: 720 });
  assert.deepStrictEqual(plain(previewSize(640, 360, 1080)), { w: 640, h: 360 });
});

test('an enlarged clip is read larger, up to what is in its file and what is allowed', () => {
  const { previewLayerSize } = fresh();
  const [out, media] = [
    { w: 406, h: 720 },
    { w: 1920, h: 1080 },
  ];
  assert.deepStrictEqual(plain(previewLayerSize(out, media, 1, 4e6)), out);
  assert.deepStrictEqual(plain(previewLayerSize(out, media, 2, 4e6)), { w: 812, h: 1440 });
  assert.deepStrictEqual(plain(previewLayerSize({ w: 1280, h: 720 }, media, 3, 4e6)), media);
  const { w, h } = previewLayerSize({ w: 1280, h: 720 }, { w: 3840, h: 2160 }, 3, 1e6);
  assert.ok(w * h < 1.02e6);
});
