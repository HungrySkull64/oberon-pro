'use strict';
// Checks that the built engine loads in Node and answers sensibly.
// Build it first with `npm run engine` (or `npm run engine:debug`).
const test = require('node:test');
const assert = require('node:assert');
const { engine, loadError } = require('../src/main/engine');

test('engine loads', () => {
  assert.ifError(loadError);
  const info = engine.engineInfo();
  assert.strictEqual(info.name, 'wavecut-engine');
  assert.match(info.version, /^\d+\.\d+\.\d+$/);
  assert.strictEqual(info.ticksPerSecond, 705600000);
});

test('frames and ticks round-trip at 29.97 fps', () => {
  const ticks = engine.frameToTicks(30, 30000, 1001);
  assert.strictEqual(ticks, (705600000 * 1001) / 1000);
  assert.strictEqual(engine.ticksToFrame(ticks, 30000, 1001), 30);
});

test('bad frame rates are refused', () => {
  assert.throws(() => engine.frameToTicks(1, 0, 1), /frame rate must be positive/);
});
