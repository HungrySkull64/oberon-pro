'use strict';
// Values of effects from a project someone else made (src/app/project/effect-values.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const effectFiles = require('./effect-files');

const w = load(
  [...effectFiles, 'project/effect-values.js'],
  ['EFFECTS', 'makeEffect', 'fittingEffect', 'SOUND_LOOKS', 'PICTURE_LOOKS', 'LAYER_LOOKS'],
  { project: { w: 1920, h: 1080, fps: 30 } },
);
const fit = (e) => plain(w.fittingEffect(e));
const paramOf = (kind) => {
  for (const def of w.EFFECTS) for (const p of def.params) if (p.type === kind) return { type: def.type, p };
  throw new Error(`No effect has a control of the kind ${kind}`);
};

test('what the app itself makes stays as it is', () => {
  for (const { type } of w.EFFECTS) {
    const e = plain(w.makeEffect(type));
    assert.deepStrictEqual(fit(e), e, type);
  }
  const looks = [w.SOUND_LOOKS, w.PICTURE_LOOKS, w.LAYER_LOOKS].flatMap((x) => Object.entries(plain(x)));
  assert.ok(looks.length > 20);
  for (const [type, list] of looks)
    for (const [name, values] of Array.isArray(list) ? list : Object.entries(list)) {
      const e = plain(w.makeEffect(type, values));
      assert.deepStrictEqual(fit(e), e, `${type}: ${name}`);
    }
});

test('a value its control could not have given becomes the usual one', () => {
  const evil = 'url(file://another-computer/share/a.png)';
  const bad = {
    color: [evil, 'red', '#fff', 7, null],
    number: ['1', null, {}],
    choice: ['no such choice', 1e9, null],
    curve: [{}, 5],
    words: [{}, null],
    font: [[], 1],
    reel: [{}],
    lut: [{ id: 1 }],
    place: ['here', { x: 1 }, 5],
  };
  for (const [kind, values] of Object.entries(bad)) {
    const { type, p } = paramOf(kind);
    for (const v of values) {
      const e = { id: 1, type, on: true, params: { [p.key]: v }, keys: { [p.key]: [{ t: 1, v, ease: 'in' }] } };
      const { params, keys } = fit(e);
      assert.deepStrictEqual(params[p.key], plain(p.v), `${kind}: ${JSON.stringify(v)}`);
      assert.deepStrictEqual(keys[p.key], [{ t: 1, v: plain(p.v), ease: 'in' }]);
    }
  }
});

test('a drawn area that is none becomes an empty one', () => {
  const area = '10 10, 60 10 r, 40 70';
  const read = (areaPath, keys) => fit({ ...w.makeEffect('blur', { area: 'drawn', areaPath }), keys });
  assert.strictEqual(read(area).params.areaPath, area);
  for (const bad of ['<svg>', '1 1, 2 2', 5, null]) assert.strictEqual(read(bad).params.areaPath, '');
  const keys = { areaPath: ['junk', area].map((v, t) => ({ t, v })) };
  assert.deepStrictEqual(
    read(area, keys).keys.areaPath.map((k) => k.v),
    ['', area],
  );
});

test('numbers stay within what their control allows, and keyframes in order', () => {
  const { type, p } = paramOf('number');
  const at = (t, v) => ({ t, v, ease: 'linear' });
  const list = [at(3, p.max), null, at('x', p.v), at(1e300, p.v), at(1, p.min)];
  const e = { id: 1, type, on: true, params: { [p.key]: 1e300, later: 'kept' }, keys: { [p.key]: list, gone: list } };
  const { params, keys } = fit(e);
  assert.ok(params[p.key] <= 1e6);
  assert.strictEqual(params.later, 'kept', 'a control of a newer app');
  assert.deepStrictEqual(keys, { [p.key]: [at(1, p.min), at(3, p.max)] });
  assert.ok(!('keys' in fit({ ...e, keys: { [p.key]: 'none' } })));
});
