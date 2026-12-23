'use strict';
// Checks what moves in the Effects panel's tiles, and the shapes sound effects draw.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const files = require('./effect-files');

const { EFFECTS, EFFECT_BY_TYPE, TILE_MOVES, TURN, tileValues, tileSeconds, movedValue, demoShape, shapeAfter } = load(
  [...files, 'fx/tile-moves.js', 'fx/demo-sound.js'],
  [
    'EFFECTS',
    'EFFECT_BY_TYPE',
    'TILE_MOVES',
    'TURN',
    'tileValues',
    'tileSeconds',
    'movedValue',
    'demoShape',
    'shapeAfter',
  ],
);
const inLibrary = EFFECTS.filter((e) => e.kind !== 'layer');

test('every effect in the library has a move of its own', () => {
  assert.deepStrictEqual(plain(Object.keys(TILE_MOVES)).sort(), plain(inLibrary.map((e) => e.type)).sort());
  const pictures = inLibrary.filter((e) => e.kind === 'video').map((e) => JSON.stringify(TILE_MOVES[e.type]));
  assert.strictEqual(new Set(pictures).size, pictures.length);
});

const allowed = (p, v) =>
  p.type === 'number' ? p.soft || (v >= p.min && v <= p.max) : p.type !== 'choice' || p.options.some((o) => o[0] === v);

test('moves use controls the effect has, and values they allow', () => {
  for (const { type } of inLibrary) {
    const { set = {}, seconds, ...paths } = TILE_MOVES[type];
    assert.ok(seconds === undefined || (seconds >= 2 && seconds <= 6), type);
    const fixed = Object.entries(set).map(([key, v]) => [key, [v]]);
    for (const [key, path] of [...Object.entries(paths), ...fixed]) {
      const p = EFFECT_BY_TYPE.get(type).params.find((x) => x.key === key);
      assert.ok(p, `${type} has no ${key}`);
      if (path === TURN) assert.strictEqual(p.unit, '°', `${type} ${key}`);
      else
        assert.ok(
          path.every((v) => allowed(p, v)),
          `${type} ${key}`,
        );
    }
  }
});

test('a move starts at the still picture and comes back to it', () => {
  assert.strictEqual(tileValues('twirl', null).angle, 160);
  assert.strictEqual(tileValues('twirl', 0).angle, 160);
  assert.strictEqual(tileValues('twirl', tileSeconds('twirl') / 3).angle, -360);
  assert.strictEqual(tileValues('twirl', tileSeconds('twirl')).angle, 160);
  const turned = [0, 0.25, 0.5, 0.75].map((x) => movedValue({ key: 'angle' }, 45, TURN, x));
  assert.deepStrictEqual(turned, [45, 135, -135, -45]);
});

test('a sound is drawn by how loud and how bright it is on each side', () => {
  const s = new Float32Array(2 * 4800);
  for (let i = 0; i < 4800; i++) s[2 * i] = 0.5 * Math.sin((2 * Math.PI * (i < 2400 ? 100 : 3200) * i) / 48000);
  const [bass, treble] = demoShape(s, 2);
  assert.ok(Math.abs(bass.left - 0.5) < 0.01 && bass.right === 0);
  assert.ok(bass.bright < 0.1 && treble.bright > 0.9);
});

test('repairs show the fault and then take it away', () => {
  const loudness = (type, values) => shapeAfter(type, values, 48, 0).reduce((sum, x) => sum + x.left, 0);
  for (const type of ['clicks', 'wind', 'hum', 'dry', 'denoise']) {
    const with0 = Math.max(...[0.3, 0.4, 0.5].map((x) => loudness(type, tileValues(type, x * tileSeconds(type)))));
    assert.ok(loudness(type, tileValues(type, null)) < with0, type);
  }
});
