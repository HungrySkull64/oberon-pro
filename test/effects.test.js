'use strict';
// Checks the effect list, the helpers that change a clip's effects, and that
// the sound effects behave. (The picture effects are shaders and need a window.)
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const cat = load('fx/catalog.js', ['EFFECTS', 'TRANSITIONS', 'makeEffect', 'withEffect', 'withoutEffect', 'withParam', 'reordered', 'clampParam', 'clipPlacement', 'clipGain', 'clipEffects']);
const { FX_PASSES, TRANSITION_PASSES } = load('fx/shaders.js', ['FX_PASSES', 'TRANSITION_PASSES']);
const { SOUND_FX, applySoundEffects } = load('fx/sound.js', ['SOUND_FX', 'applySoundEffects']);

test('every effect in the list has its code, and names are not repeated', () => {
  const placed = ['transform', 'opacity', 'blend']; // done when layers are stacked
  for (const e of cat.EFFECTS) {
    assert.ok(e.kind === 'audio' ? SOUND_FX[e.type] : FX_PASSES[e.type] || placed.includes(e.type), e.type);
    for (const p of e.params) if (p.type === 'choice') assert.ok(p.options.some((o) => o[0] === p.v), `${e.type}.${p.key}`);
  }
  for (const t of cat.TRANSITIONS) assert.ok(t.type === 'dissolve' || TRANSITION_PASSES[t.type], t.type);
  const names = plain(cat.EFFECTS.map((e) => `${e.kind} ${e.name}`));
  assert.strictEqual(new Set(names).size, names.length);
});

test('changing effects never touches the old list (undo depends on it)', () => {
  const a = cat.makeEffect('blur');
  const b = cat.makeEffect('glow');
  const list = Object.freeze([Object.freeze(a), Object.freeze(b)]);
  assert.strictEqual(cat.withParam(list, a.id, 'radius', 99)[0].params.radius, 99);
  assert.strictEqual(a.params.radius, 20);
  assert.deepStrictEqual(plain(cat.reordered(list, b.id, a.id).map((e) => e.type)), ['glow', 'blur']);
  assert.deepStrictEqual(plain(cat.reordered(list, a.id, undefined).map((e) => e.type)), ['glow', 'blur']);
  assert.deepStrictEqual(plain(cat.withoutEffect(list, a.id).map((e) => e.type)), ['glow']);
  assert.strictEqual(list.length, 2);
});

test('a clip takes only one of the single effects', () => {
  const one = cat.withEffect([], cat.makeEffect('volume'));
  assert.strictEqual(cat.withEffect(one, cat.makeEffect('volume')).length, 1);
  assert.strictEqual(cat.withEffect(one, cat.makeEffect('echo')).length, 2);
});

test('a clip without effects sits still, and turned-off effects do nothing', () => {
  const still = { x: 0, y: 0, scale: 100, rotation: 0, opacity: 1, blend: 'source-over' };
  assert.deepStrictEqual(plain(cat.clipPlacement({ effects: [] })), still);
  const off = { ...cat.makeEffect('transform', { x: 50 }), on: false };
  assert.deepStrictEqual(plain(cat.clipPlacement({ effects: [off] })), still);
  assert.strictEqual(cat.clipGain({ effects: [cat.makeEffect('volume', { level: 20 })] }), 10);
});

const FRAMES = 48000;
function testTone() {
  const s = new Float32Array(FRAMES * 2);
  for (let i = 0; i < FRAMES; i++) { s[2 * i] = 0.5 * Math.sin(i * 0.06); s[2 * i + 1] = 0.4 * Math.sin(i * 0.011); }
  return s;
}

test('sound effects give the same result whatever the block size', () => {
  for (const type of Object.keys(SOUND_FX)) {
    const effects = [cat.makeEffect(type)];
    const whole = testTone();
    applySoundEffects(effects, whole, FRAMES, 2, {});
    const parts = testTone();
    const state = {};
    for (let i = 0; i < FRAMES; i += 1024) {
      const n = Math.min(1024, FRAMES - i);
      applySoundEffects(effects, parts.subarray(2 * i, 2 * (i + n)), n, 2 + i / 48000, state);
    }
    let worst = 0;
    let peak = 0;
    for (let i = 0; i < whole.length; i++) { worst = Math.max(worst, Math.abs(whole[i] - parts[i])); peak = Math.max(peak, Math.abs(whole[i])); }
    assert.ok(Number.isFinite(worst) && worst < 1e-4, `${type} differs by ${worst}`);
    assert.ok(peak > 0.01 && peak < 2.5, `${type} peaks at ${peak}`);
  }
});

test('sound effects stay under control at their extremes', () => {
  for (const def of cat.EFFECTS.filter((e) => e.kind === 'audio')) {
    for (const end of ['min', 'max']) {
      const s = testTone();
      applySoundEffects([cat.makeEffect(def.type, Object.fromEntries(def.params.map((p) => [p.key, p[end]])))], s, FRAMES, 0, {});
      assert.ok(s.every((v) => Number.isFinite(v) && Math.abs(v) < 100), `${def.type} at ${end}`);
    }
  }
});
