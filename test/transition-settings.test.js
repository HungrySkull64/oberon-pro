'use strict';
// The transitions' controls, ready-made settings and what is kept on a clip
// (src/app/fx/transition-settings.js). How they look are shaders, which need a window.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const files = require('./effect-files');

const stored = {};
const t = load(
  files,
  [
    ...['TRANSITIONS', 'TRANSITION_GROUPS', 'TRANSITION_BY_TYPE', 'TRANSITION_LOOKS', 'TRANSITION_LOOK'],
    ...['setKind', 'changeSetting', 'settingsOf', 'hasShader', 'asEffect'],
    ...['looksOf', 'withLook', 'currentLook', 'nextLook', 'ownLooks'],
  ],
  { localStorage: { getItem: (k) => stored[k] ?? null, setItem: (k, v) => (stored[k] = v) } },
);
const right = (p, v) => {
  if (p.type === 'number') return Number.isFinite(v) && v >= p.min && v <= p.max;
  if (p.type === 'color') return /^#[0-9a-f]{6}$/.test(v);
  return p.options.some(([o]) => o === v);
};

test('every transition has a name, a group and controls that start within their range', () => {
  for (const key of ['type', 'name'])
    assert.strictEqual(new Set(t.TRANSITIONS.map((x) => x[key])).size, t.TRANSITIONS.length, key);
  for (const { type, about, group, params, pass } of t.TRANSITIONS) {
    assert.ok(about && group && params.length > 1, type);
    assert.strictEqual(new Set(params.map((p) => p.key)).size, params.length, type);
    for (const p of params) {
      assert.ok(right(p, p.v), `${type}.${p.key}`);
      assert.ok(p.shown || p.key === 'flip' || new RegExp(`u_${p.key}\\b`).test(pass.body), `${type}.${p.key} is used`);
    }
  }
});

test('every ready-made setting is one its transition has, within its range', () => {
  for (const [type, looks] of Object.entries(t.TRANSITION_LOOKS)) {
    const def = t.TRANSITION_BY_TYPE.get(type);
    assert.ok(def, type);
    for (const [name, values] of Object.entries(looks))
      for (const [key, v] of Object.entries(values)) {
        const p = def.params.find((x) => x.key === key);
        assert.ok(p && right(p, v), `${type}, ${name}: ${key} ${v}`);
      }
  }
  assert.deepStrictEqual(plain(t.TRANSITIONS.map((x) => x.type).filter((type) => !t.TRANSITION_LOOKS[type])), []);
});

test('another style starts with its own settings, and undo keeps the old ones', () => {
  const clip = { tin: 1, tinKind: 'wipe', tinSet: { soft: 40 } };
  const holder = { clip, side: 'tin' };
  const before = { ...clip };
  t.changeSetting(holder, 'tilt', 20);
  assert.deepStrictEqual(plain([before.tinSet, clip.tinSet]), [{ soft: 40 }, { soft: 40, tilt: 20 }]);
  t.setKind(holder, 'wipe');
  assert.ok(clip.tinSet, 'the same style keeps them');
  t.setKind(holder, 'cube');
  assert.deepStrictEqual([clip.tinKind, clip.tinSet], ['cube', undefined]);
});

test('what a project file holds is only used where it makes sense', () => {
  const def = t.TRANSITION_BY_TYPE.get('shape');
  const wrong = { shape: 'boat', points: 'many', many: 5000, tone: 'red', line: NaN, extra: 1 };
  const set = t.settingsOf(def, wrong);
  assert.deepStrictEqual([set.shape, set.points, set.many, set.tone, set.line], ['heart', 5, 12, '#ffffff', 0]);
  assert.ok(!('extra' in set));
  assert.strictEqual(t.settingsOf(def, 'nonsense').shape, 'heart');
});

test('a dissolve needs a shader only once its settings are changed', () => {
  assert.strictEqual(t.hasShader({ type: 'dissolve' }), false);
  assert.strictEqual(t.hasShader({ type: 'dissolve', set: { soft: 0 } }), false);
  assert.strictEqual(t.hasShader({ type: 'dissolve', set: { soft: 20 } }), true);
  assert.strictEqual(t.hasShader({ type: 'wipe' }), true);
  assert.strictEqual(t.hasShader({ type: 'unknown' }), false);
});

test('looks are put on, recognised, stepped through and saved, apart from those of effects', () => {
  const holder = { clip: { tin: 1, tinKind: 'zoom' }, side: 'tin' };
  assert.strictEqual(t.currentLook(t.asEffect(holder)).name, 'Standard');
  const next = t.nextLook(t.asEffect(holder), 1);
  holder.clip.tinSet = t.withLook(t.asEffect(holder), next).params;
  assert.strictEqual(t.currentLook(t.asEffect(holder)).name, next.name);
  t.changeSetting(holder, 'amount', 222);
  assert.strictEqual(t.currentLook(t.asEffect(holder)), undefined);
  t.ownLooks.put(`${t.TRANSITION_LOOK}zoom`, 'Mine', t.asEffect(holder).params);
  assert.strictEqual(t.currentLook(t.asEffect(holder)).name, 'Mine');
  assert.ok(!t.looksOf('zoom').some((l) => l.name === 'Mine'));
});
