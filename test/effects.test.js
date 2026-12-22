'use strict';
// Checks the effect list, the helpers that change a clip's effects, and that
// the sound effects behave. (The picture effects are shaders and need a window.)
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const files = [
  'params',
  'glsl',
  'sound',
  'sound-parts',
  ...[
    'frame',
    'shape',
    'text',
    'backdrop',
    'color',
    'blur',
    'distort',
    'tiles',
    'texture',
    'drawn',
    'originals',
    'gradient',
    'sound-level',
    'sound-tone',
    'sound-voice',
    'sound-space',
    'sound-motion',
    'sound-rhythm',
    'sound-originals',
  ].map((f) => `effects/${f}`),
  'catalog',
  'transitions',
  'clip-effects',
  'keys',
].map((f) => `fx/${f}.js`);
const cat = load(files, [
  'EFFECTS',
  'TRANSITIONS',
  'makeEffect',
  'withEffect',
  'withoutEffect',
  'withParam',
  'reordered',
  'clipPlacement',
  'clipGain',
  'largestScale',
  'applySoundEffects',
  'valueAt',
  'paramsAt',
  'withKey',
  'withKeys',
  'withValue',
  'reversedKeys',
  'keysOf',
  'effectParam',
]);
const { applySoundEffects } = cat;
const soundTypes = cat.EFFECTS.filter((e) => e.kind === 'audio').map((e) => e.type);

test('every effect has its code, and names and controls are not repeated', () => {
  const placed = ['transform', 'opacity', 'blend']; // done when layers are stacked
  for (const e of cat.EFFECTS) {
    assert.ok(e.kind === 'audio' ? e.run : e.passes || e.frame || placed.includes(e.type), e.type);
    assert.strictEqual(new Set(e.params.map((p) => p.key)).size, e.params.length, e.type);
    for (const p of e.params)
      if (p.type === 'choice')
        assert.ok(
          p.options.some((o) => o[0] === p.v),
          `${e.type}.${p.key}`,
        );
    for (const k of Object.keys(e.demo || {}))
      assert.ok(
        e.params.some((p) => p.key === k),
        `${e.type} demo ${k}`,
      );
  }
  for (const t of cat.TRANSITIONS) assert.ok(t.type === 'dissolve' || t.pass, t.type);
  for (const list of [cat.EFFECTS.map((e) => e.type), cat.EFFECTS.map((e) => `${e.kind} ${e.name}`)]) {
    assert.strictEqual(new Set(list).size, list.length);
  }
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
  for (let i = 0; i < FRAMES; i++) {
    s[2 * i] = 0.5 * Math.sin(i * 0.06);
    s[2 * i + 1] = 0.4 * Math.sin(i * 0.011);
  }
  return s;
}

test('sound effects give the same result whatever the block size', () => {
  for (const type of soundTypes) {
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
    for (let i = 0; i < whole.length; i++) {
      worst = Math.max(worst, Math.abs(whole[i] - parts[i]));
      peak = Math.max(peak, Math.abs(whole[i]));
    }
    assert.ok(Number.isFinite(worst) && worst < 1e-4, `${type} differs by ${worst}`);
    assert.ok(peak > 0.01 && peak < 2.5, `${type} peaks at ${peak}`);
  }
});

const extreme = (p, end) => (p.type === 'choice' ? p.options[end === 'min' ? 0 : p.options.length - 1][0] : p[end]);

test('sound effects stay under control at their extremes', () => {
  for (const def of cat.EFFECTS.filter((e) => e.kind === 'audio')) {
    for (const end of ['min', 'max']) {
      const s = testTone();
      applySoundEffects(
        [cat.makeEffect(def.type, Object.fromEntries(def.params.map((p) => [p.key, extreme(p, end)])))],
        s,
        FRAMES,
        0,
        {},
      );
      assert.ok(
        s.every((v) => Number.isFinite(v) && Math.abs(v) < 100),
        `${def.type} at ${end}`,
      );
    }
  }
});

test('a keyframed control goes from one value to the next, and stays put outside them', () => {
  const twirl = cat.makeEffect('twirl');
  let list = cat.withKey([twirl], twirl.id, 'angle', 0, -720);
  list = cat.withKey(list, twirl.id, 'angle', 10, 720);
  const at = (t) => cat.paramsAt(list[0], t).angle;
  assert.deepStrictEqual([-5, 0, 2.5, 5, 10, 20].map(at), [-720, -720, -360, 0, 720, 720]);
  assert.strictEqual(cat.paramsAt(list[0], 5).radius, 70); // the others stay as they are
  assert.strictEqual(twirl.keys, undefined);
});

test('easing, holding, colors and choices', () => {
  const e = {
    ...cat.makeEffect('gradwash'),
    keys: {
      from: [
        { t: 0, v: '#000000', ease: 'linear' },
        { t: 1, v: '#ff8000', ease: 'linear' },
      ],
      mode: [
        { t: 0, v: 'screen', ease: 'linear' },
        { t: 1, v: 'color', ease: 'linear' },
      ],
      angle: [
        { t: 0, v: 0, ease: 'hold' },
        { t: 1, v: 90, ease: 'smooth' },
        { t: 2, v: 180, ease: 'linear' },
      ],
    },
  };
  assert.strictEqual(cat.paramsAt(e, 0.5).from, '#804000');
  assert.strictEqual(cat.paramsAt(e, 0.99).mode, 'screen');
  assert.strictEqual(cat.paramsAt(e, 1).mode, 'color');
  assert.strictEqual(cat.paramsAt(e, 0.99).angle, 0);
  assert.strictEqual(cat.paramsAt(e, 1.5).angle, 135);
  assert.ok(cat.paramsAt(e, 1.1).angle < 99);
});

test('changing a keyframed control sets a keyframe, any other just changes', () => {
  const b = cat.makeEffect('blur');
  const plainly = cat.withValue([b], b.id, 'radius', 50, 3);
  assert.strictEqual(plainly[0].params.radius, 50);
  assert.strictEqual(plainly[0].keys, undefined);
  const keyed = cat.withValue(cat.withKey([b], b.id, 'radius', 1, 10), b.id, 'radius', 50, 3);
  assert.deepStrictEqual(plain(cat.keysOf(keyed[0], 'radius').map((k) => [k.t, k.v])), [
    [1, 10],
    [3, 50],
  ]);
  const again = cat.withValue(keyed, b.id, 'radius', 60, 3.001); // the same frame
  assert.strictEqual(cat.keysOf(again[0], 'radius').length, 2);
  const cleared = cat.withKeys(again, b.id, 'radius', [], 33);
  assert.strictEqual(cleared[0].keys, undefined);
  assert.strictEqual(cleared[0].params.radius, 33);
});

test('playing keyframes backwards mirrors the values and their easing', () => {
  const keys = [
    { t: 1, v: 0, ease: 'hold' },
    { t: 2, v: 5, ease: 'smooth' },
    { t: 5, v: 9, ease: 'linear' },
  ];
  const back = plain(cat.reversedKeys(keys));
  assert.deepStrictEqual(
    back.map((k) => [k.t, k.v]),
    [
      [1, 9],
      [4, 5],
      [5, 0],
    ],
  );
  assert.deepStrictEqual(
    back.map((k) => k.ease),
    ['smooth', 'hold', 'linear'],
  );
});

test('placement, volume and export sharpness follow keyframes', () => {
  const t = cat.makeEffect('transform');
  let effects = cat.withKey([t], t.id, 'scale', 2, 100);
  effects = cat.withKey(effects, t.id, 'scale', 4, 300);
  const clip = { start: 10, in: 2, effects }; // its media time 2 is at 10 on the timeline
  assert.strictEqual(cat.clipPlacement(clip, 11).scale, 200);
  assert.strictEqual(cat.largestScale(clip), 300);
  const v = cat.makeEffect('volume');
  const sound = { effects: cat.withKey(cat.withKey([v], v.id, 'level', 0, 0), v.id, 'level', 1, -40) };
  assert.ok(Math.abs(cat.clipGain(sound, 0.5) - 0.1) < 1e-9);
});

test('keyframed sound effects do not depend on the block size', () => {
  for (const type of ['volume', 'pitch', 'sweep', 'echo', 'eq']) {
    const def = cat.EFFECTS.find((e) => e.type === type);
    const p = def.params.find((x) => x.type === 'number');
    const e = cat.makeEffect(type);
    const effects = cat.withKey(cat.withKey([e], e.id, p.key, 2, p.min), e.id, p.key, 3, p.max);
    const whole = testTone();
    applySoundEffects(effects, whole, FRAMES, 2, {});
    const parts = testTone();
    const state = {};
    for (let i = 0; i < FRAMES; i += 1024) {
      const n = Math.min(1024, FRAMES - i);
      applySoundEffects(effects, parts.subarray(2 * i, 2 * (i + n)), n, 2 + i / 48000, state);
    }
    assert.ok(
      whole.every((v, i) => Math.abs(v - parts[i]) < 1e-3),
      type,
    );
  }
});
