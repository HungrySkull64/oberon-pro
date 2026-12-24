'use strict';
// What the speed check makes of its numbers: which settings suit a computer, and the words.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const check = load(
  ['export/plan.js', 'speed-check/verdict.js'],
  ['bestSettings', 'settingChanges', 'cardName', 'isMadeUpCard', 'shortResults', 'fullResults'],
);

const timing = (fps) => ({ fps, reading: 1, drawing: 2 });
const results = ([p1080, p720, p540, p360], more = {}) => ({
  computer: { system: 'Windows_NT 10.0', processor: 'A processor', threads: 8, memory: 16, card: 'A card' },
  effects: true,
  play: { 1080: timing(p1080), 720: timing(p720), 540: timing(p540), 360: timing(p360) },
  uhd: timing(200),
  exact: { hd: 60, uhd: 120 },
  strip: 300,
  exports: { processor: timing(60), card: { ...timing(120), encoder: 'nvidia' } },
  cardFailed: false,
  ...more,
});
const usual = { lines: 720, level: 'auto', lighter: false, copies: true, encoder: 'card' };
const changes = (r, now = usual) => plain(check.settingChanges(check.bestSettings(r), now));

test('the sharpest preview that plays with room to spare', () => {
  const lines = (speeds) => check.bestSettings(results(speeds)).lines;
  assert.strictEqual(lines([90, 150, 200, 300]), 1080);
  assert.strictEqual(lines([44, 46, 80, 120]), 720);
  assert.strictEqual(lines([10, 20, 46, 80]), 540);
  assert.strictEqual(lines([1, 2, 3, 4]), 360);
});

test('says only what should change', () => {
  assert.deepStrictEqual(changes(results([40, 60, 90, 120])), []);
  assert.deepStrictEqual(changes(results([5, 10, 20, 50])), [
    {
      name: 'Lighter while playing',
      from: 'Off',
      to: 'On',
      set: { level: 'auto', lighter: true },
    },
  ]);
  // Another way to play at the same sharpness stays as the person chose it.
  assert.deepStrictEqual(changes(results([40, 60, 90, 120]), { ...usual, level: 720 }), []);
});

test('lighter copies are asked for when 4K is heavy, and never turned off', () => {
  const speeds = [40, 60, 90, 120];
  const off = { ...usual, copies: false };
  assert.deepStrictEqual(changes(results(speeds), off), []);
  const heavy = [{ uhd: timing(80) }, { exact: { hd: 60, uhd: 500 } }];
  for (const more of heavy) assert.deepStrictEqual(changes(results(speeds, more), off)[0].set, { copies: true });
});

test('exports are made by whichever is quicker', () => {
  const encoder = (more) => check.bestSettings(results([40, 60, 90, 120], more)).encoder;
  assert.strictEqual(encoder({}), 'card');
  const slow = { processor: timing(60), card: { ...timing(30), encoder: 'intel' } };
  assert.strictEqual(encoder({ exports: slow }), 'processor');
  const none = { processor: timing(60), card: null };
  assert.strictEqual(encoder({ exports: none }), null, 'without a card the setting makes no difference');
  assert.strictEqual(encoder({ exports: none, cardFailed: true }), 'processor');
});

test('graphics cards go by their plain name', () => {
  const names = {
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'NVIDIA GeForce RTX 3060',
    'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'AMD Radeon(TM) Graphics',
    'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)': 'ANGLE Metal Renderer: Apple M2',
    'Some card': 'Some card',
  };
  for (const [renderer, name] of Object.entries(names)) assert.strictEqual(check.cardName(renderer), name);
  assert.ok(check.isMadeUpCard('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)'));
  assert.ok(!check.isMadeUpCard('NVIDIA GeForce RTX 3060'));
});

test('the results in words', () => {
  const short = Object.fromEntries(plain(check.shortResults(results([40, 60, 90, 120]))));
  assert.strictEqual(short['Playing an edit'], 'Smooth at 720p');
  assert.strictEqual(short['Exporting a minute'], 'About 15 s with your NVIDIA card');
  const full = check.fullResults(results([40, 60, 90, 120]), '1.2.0', usual);
  for (const part of ['1.2.0', 'A card', '720p: 60.0 fps', 'nvidia, 120.0 fps', '4K 120 ms'])
    assert.ok(full.includes(part), `${part} is missing`);
});
