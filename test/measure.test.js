'use strict';
// Faders, and bringing the whole mix to a loudness goal (src/app/mixer/measure.js).
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');
const files = require('./effect-files');
const { mixerFiles } = require('./mixer-files');

const m = load(
  [...files, 'project/settings.js', ...mixerFiles, 'mixer/measure.js'],
  ['faderPlace', 'faderLevel', 'levelText', 'mixBroughtTo', 'LOUD_GOALS', 'makeEffect'],
  { AUDIO_RATE: 48000, project: { effects: [] } },
);
const goal = m.LOUD_GOALS.online;

test('a fader and the marks beside it agree, with 0 dB high up', () => {
  for (const db of [-60, -30, -6, 0, 12]) assert.ok(Math.abs(m.faderLevel(m.faderPlace(db)) - db) < 1e-9);
  assert.ok(m.faderPlace(0) > 0.6 && m.faderPlace(-12) > 0.4);
  assert.strictEqual(m.levelText(-60), 'Off');
  assert.strictEqual(m.levelText(3), '+3.0');
});

test('with room above the peaks only the volume changes', () => {
  const next = m.mixBroughtTo(goal, { volume: 1, effects: [] }, { whole: -20, peak: -9 });
  assert.strictEqual(next.volume, 7);
  assert.strictEqual(next.effects.length, 0);
  const down = m.mixBroughtTo(goal, { volume: 0, effects: [] }, { whole: -8, peak: -0.1 });
  assert.strictEqual(down.volume, -6);
  assert.strictEqual(down.effects.length, 0);
});

test('without it a limiter holds the peaks under the goal', () => {
  const next = m.mixBroughtTo(goal, { volume: 2, effects: [] }, { whole: -20, peak: -3 });
  assert.strictEqual(next.volume, 0);
  const [limiter] = next.effects;
  assert.strictEqual(limiter.params.boost, 8);
  assert.ok(limiter.params.top <= goal.peak && limiter.params.top > goal.peak - 1);
});

test('a limiter that is there already is set, not joined by another', () => {
  const effects = [m.makeEffect('limiter', { boost: 6, top: -1.3 })];
  const next = m.mixBroughtTo(goal, { volume: 0, effects }, { whole: -15, peak: -0.8 });
  assert.strictEqual(next.effects.length, 1);
  assert.strictEqual(next.effects[0].params.boost, 7);
  assert.ok(next.effects[0].params.top < -1.3);
  assert.strictEqual(effects[0].params.boost, 6);
});
