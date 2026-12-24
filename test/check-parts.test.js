'use strict';
// What counts as a problem in the parts the app is built on (scripts/check-parts.js).
const test = require('node:test');
const assert = require('node:assert');
const { sortProblems, electronTrouble, ffmpegTrouble } = require('../scripts/check-parts');

test('problems are sorted by whether the part ships with the app', () => {
  const problem = (name) => ({ name, title: 'bad', url: 'https://example.org' });
  const lock = {
    packages: { 'node_modules/electron': { dev: true }, 'node_modules/onnx': {}, 'node_modules/lint': { dev: true } },
  };
  const vulnerabilities = {
    electron: { nodes: ['node_modules/electron'], via: [problem('electron')] },
    onnx: { nodes: ['node_modules/onnx'], via: [problem('onnx')] },
    lint: { nodes: ['node_modules/lint'], via: [problem('lint'), 'other'] },
  };
  const line = (name) => `${name}: bad (https://example.org)`;
  assert.deepStrictEqual(sortProblems({ vulnerabilities }, lock), {
    shipped: [line('electron'), line('onnx')],
    tools: [line('lint')],
  });
});

test('Electron may be a little behind, but not for long, and never too old', () => {
  const now = Date.parse('2026-12-23');
  const times = {
    created: '2013-01-01',
    '42.9.0': '2026-12-01',
    '45.8.1': '2026-12-01',
    '45.8.2': '2026-12-18',
    '45.10.0': '2026-12-20',
    '46.0.0-beta.7': '2026-12-22',
  };
  assert.strictEqual(electronTrouble('45.10.0', times, now), null);
  assert.strictEqual(electronTrouble('45.8.1', times, now), null, 'the newer ones are only days old');
  assert.match(electronTrouble('45.8.1', times, now + 30 * 24 * 3600e3), /update to 45\.10\.0/);
  assert.match(electronTrouble('42.9.0', times, now), /no longer gets security fixes/);
});

test('FFmpeg may not get old', () => {
  assert.strictEqual(ffmpegTrouble('2026-12-23', Date.parse('2027-03-01')), null);
  assert.match(ffmpegTrouble('2026-12-23', Date.parse('2027-04-01')), /move to a newer one/);
});
