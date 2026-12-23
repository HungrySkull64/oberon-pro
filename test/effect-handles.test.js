'use strict';
// What the Adjust panel's sliders, ready-made settings, curves and spots work out.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { load, plain } = require('./window-script');

// The effects' own scripts, in the order the page loads them.
const page = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
const scripts = [...page.matchAll(/src="app\/((?:fx|color)\/[^"]+)"/g)].map((m) => m[1]);
const files = scripts.slice(0, scripts.indexOf('fx/looks.js') + 1);
const kept = {};
const localStorage = {
  getItem: (k) => kept[k] ?? null,
  setItem: (k, v) => {
    kept[k] = v;
  },
};
const w = load(
  files,
  [
    ...[
      'EFFECTS',
      'SOUND_LOOKS',
      'PICTURE_LOOKS',
      'LAYER_LOOKS',
      'makeEffect',
      'effectParam',
      'alongOf',
      'valueAlong',
      'valueAt',
    ],
    ...['looksOf', 'withLook', 'currentLook', 'nextLook', 'ownLooks', 'withKey', 'newEffect', 'biquad', 'biquadDb'],
    ...['applySoundEffects', 'EFFECT_BY_TYPE'],
  ],
  {
    ...{ localStorage, clipEnd: (c) => c.start + c.out - c.in, mediaTime: (c, t) => c.in + t - c.start },
    ...{ firstOf: (c) => c.in, wayOf: () => 1 },
  },
);

test('every ready-made setting is one its effect has, within its range', () => {
  for (const [type, looks] of Object.entries({ ...w.SOUND_LOOKS, ...w.PICTURE_LOOKS, ...w.LAYER_LOOKS })) {
    assert.ok(w.EFFECT_BY_TYPE.has(type), type);
    for (const [name, values] of Object.entries(looks)) {
      assert.ok(Object.keys(values).length, `${type} "${name}" changes nothing`);
      for (const [key, v] of Object.entries(values)) {
        const p = w.effectParam(type, key);
        assert.ok(p, `${type} "${name}" sets ${key}`);
        if (p.type === 'number') assert.ok(v >= p.min && v <= p.max, `${type} "${name}" ${key}`);
        if (p.type === 'choice')
          assert.ok(
            p.options.some((o) => o[0] === v),
            `${type} "${name}" ${key}`,
          );
        if (p.type === 'color') assert.match(v, /^#[0-9a-f]{6}$/);
      }
    }
  }
});

test('looks are put on, recognised and stepped through', () => {
  const e = w.makeEffect('echo');
  assert.strictEqual(w.currentLook(e).name, 'Standard');
  const next = w.withLook(e, w.nextLook(e, 1));
  assert.strictEqual(w.currentLook(next).name, 'Slapback');
  assert.strictEqual(w.nextLook(e, -1).name, 'Doubled');
  assert.strictEqual(w.currentLook({ ...next, params: { ...next.params, mix: 41 } }), undefined);
  assert.strictEqual(e.params.time, 320);
});

test('a look leaves keyframed controls and the area alone', () => {
  const blur = w.makeEffect('blur', { area: 'oval' });
  const [keyed] = w.withKey([blur], blur.id, 'radius', 1, 77);
  const soft = w.looksOf('blur').find((l) => l.name === 'Soft');
  assert.strictEqual(w.withLook(keyed, soft).params.radius, 20);
  assert.strictEqual(w.withLook(blur, soft).params.radius, 6);
  assert.strictEqual(w.withLook(blur, soft).params.area, 'oval');
});

test('a look for text leaves the words and where they are', () => {
  const e = w.makeEffect('text', { words: 'Hello', x: 120, size: 90 });
  const next = w.withLook(e, w.nextLook(e, 1));
  assert.strictEqual(w.currentLook(next).name, 'Caption');
  assert.deepStrictEqual([next.params.words, next.params.x, next.params.size], ['Hello', 120, 90]);
});

test('people can save and forget their own', () => {
  const e = w.makeEffect('echo', { time: 111 });
  w.ownLooks.put('echo', 'Mine', e.params);
  assert.strictEqual(w.currentLook(e).name, 'Mine');
  assert.deepStrictEqual(JSON.parse(kept['effect-presets']).echo.Mine.time, 111);
  w.ownLooks.put('echo', 'Mine', null);
  assert.strictEqual(w.currentLook(e), undefined);
});

test('pitch and time sliders move in even steps for the ear', () => {
  const hz = w.effectParam('sweep', 'freq');
  assert.ok(Math.abs(w.valueAlong(hz, 0.5) - Math.sqrt(30 * 18000)) < 1e-6);
  for (const e of w.EFFECTS) {
    for (const p of e.params.filter((x) => x.type === 'number')) {
      assert.ok(Math.abs(w.valueAlong(p, w.alongOf(p, p.v)) - p.v) < 1e-6 * (p.max - p.min), `${e.type} ${p.key}`);
    }
  }
  const e = w.makeEffect('sweep');
  let list = w.withKey([e], e.id, 'freq', 0, 100);
  list = w.withKey(list, e.id, 'freq', 1, 10000);
  assert.ok(Math.abs(w.valueAt(list[0], hz, 0.5) - 1000) < 1e-6);
});

test("a filter's drawn curve is what it does to sound", () => {
  const e = w.makeEffect('equalizer', { g2: -9, g3: 12, g5: 6 });
  const def = w.EFFECT_BY_TYPE.get('equalizer');
  for (const hz of [60, 280, 1000, 5000, 12000]) {
    const n = 48000;
    const s = new Float32Array(n * 2);
    for (let i = 0; i < n * 2; i++) s[i] = 0.1 * Math.sin((2 * Math.PI * hz * (i >> 1)) / 48000);
    w.applySoundEffects([e], s, n, 0, {});
    let sum = 0;
    for (let i = n; i < n * 2; i++) sum += s[i] * s[i];
    const peak = Math.sqrt((2 * sum) / n);
    const drawn = plain(def.filters(e.params)).reduce((db, f) => db + w.biquadDb(w.biquad(...f), hz), 0);
    assert.ok(Math.abs(20 * Math.log10(peak / 0.1) - drawn) < 0.1, `${hz} Hz`);
  }
});

test('Tape Stop arrives with keyframes at the playhead, or at the start of the clip', () => {
  const clip = { start: 10, in: 5, out: 15 };
  const times = (t) => plain(w.newEffect('tapestop', clip, t).keys.speed.map((k) => [k.t, k.v]));
  assert.deepStrictEqual(times(12), [
    [7, 100],
    [8.2, 0],
  ]);
  assert.deepStrictEqual(times(40), [
    [5, 100],
    [6.2, 0],
  ]);
});
