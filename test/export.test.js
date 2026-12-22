'use strict';
// Export's sums (src/app/export/plan.js) and its files (src/main/export.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { load, plain } = require('./window-script');
const { partPath, freeName, samePath } = require('../src/main/export-files');

const plan = load('export/plan.js', [
  'EXPORT_FORMATS',
  'EXPORT_SIZES',
  'EXPORT_RATES',
  'EXPORT_QUALITIES',
  'EXPORT_PRESETS',
  'EXPORT_MAX_LAYER',
  'exportSize',
  'exportLayerSize',
  'exportPart',
  'parseRate',
  'frameCount',
  'timeLeft',
  'madeText',
]);

test('sizes follow the project shape', () => {
  assert.deepStrictEqual(plain(plan.exportSize(1920, 1080, 1080)), { w: 1920, h: 1080 });
  assert.deepStrictEqual(plain(plan.exportSize(1080, 1920, 2160)), { w: 2160, h: 3840 });
  assert.deepStrictEqual(plain(plan.exportSize(1080, 1080, 720)), { w: 720, h: 720 });
  assert.deepStrictEqual(plain(plan.exportSize(1920, 1080, 720)), { w: 1280, h: 720 });
  assert.deepStrictEqual(plain(plan.exportSize(1280, 544, 'project')), { w: 1280, h: 544 });
});

test('enlarged clips are decoded at their real size, not blown up', () => {
  const vertical = { w: 1080, h: 1920 };
  // Not enlarged: just the frame.
  assert.deepStrictEqual(plain(plan.exportLayerSize(vertical, 1920, 1080, 1)), vertical);
  // A wide clip filling a vertical video: decoded so its 1920 pixels are all there.
  assert.strictEqual(plan.exportLayerSize(vertical, 1920, 1080, 3.17).w, 1920);
  // Never beyond the limit, and never below the frame for small clips.
  const big = plan.exportLayerSize(vertical, 7680, 4320, 5);
  assert.ok(big.w * big.h <= plan.EXPORT_MAX_LAYER * 1.01);
  assert.deepStrictEqual(plain(plan.exportLayerSize(vertical, 320, 180, 4)), vertical);
});

test('presets only use choices that exist', () => {
  for (const p of plan.EXPORT_PRESETS) {
    assert.ok(
      plan.EXPORT_FORMATS[p.set.format] &&
        plan.EXPORT_SIZES[p.set.size] &&
        (p.set.rate === 'project' || plan.EXPORT_RATES[p.set.rate]) &&
        plan.EXPORT_QUALITIES[p.set.quality],
      p.id,
    );
  }
});

test('exports everything, or only from In to Out', () => {
  assert.deepStrictEqual(plain(plan.exportPart('all', 2, 5, 10)), { from: 0, to: 10 });
  assert.deepStrictEqual(plain(plan.exportPart('marks', 2, 5, 10)), { from: 2, to: 5 });
  assert.deepStrictEqual(plain(plan.exportPart('marks', 2, null, 10)), { from: 2, to: 10 });
  assert.deepStrictEqual(plain(plan.exportPart('marks', null, 5, 10)), { from: 0, to: 5 });
  // Clips were deleted since: never past the timeline's end.
  assert.deepStrictEqual(plain(plan.exportPart('marks', 2, 12, 10)), { from: 2, to: 10 });
});

test('frame counts', () => {
  assert.strictEqual(plan.frameCount(10, plan.parseRate('30/1')), 300);
  assert.strictEqual(plan.frameCount(10.01, plan.parseRate('30000/1001')), 300);
  assert.strictEqual(plan.frameCount(0.001, plan.parseRate('30/1')), 1);
});

test('says how long it took and what made it', () => {
  assert.strictEqual(plan.madeText(12.3, 'nvidia'), '12 s with your NVIDIA card');
  assert.strictEqual(plan.madeText(75, 'processor'), '1 min 15 s with the processor');
  assert.strictEqual(plan.madeText(0.2), '1 s');
});

test('time left', () => {
  assert.strictEqual(plan.timeLeft(1, 0.5), '');
  assert.strictEqual(plan.timeLeft(30, 0.5), 'about 30 s left');
  assert.strictEqual(plan.timeLeft(60, 0.25), 'about 3 min left');
});

test('unfinished files keep their type and names never collide', () => {
  assert.strictEqual(partPath(path.join('a', 'My edit.mp4')), path.join('a', 'My edit.exporting.mp4'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-names-'));
  assert.strictEqual(freeName(dir, 'My edit', 'mp4'), path.join(dir, 'My edit.mp4'));
  fs.writeFileSync(path.join(dir, 'My edit.mp4'), '');
  assert.strictEqual(freeName(dir, 'My edit', 'mp4'), path.join(dir, 'My edit 2.mp4'));
  fs.rmSync(dir, { recursive: true });
  assert.ok(samePath('/a/b/../c.mp4', '/a/c.mp4'));
});
