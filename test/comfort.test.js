'use strict';
// Text size and calm animations: reading what was kept, and doing as the computer is
// set until something is chosen.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const open = (kept, reduced = false) =>
  load('core/comfort.js', ['comfort', 'calmMotion', 'readComfort'], {
    localStorage: { getItem: () => kept },
    matchMedia: () => ({ matches: reduced }),
  });

test('nothing kept yet, or nothing readable, gives the normal settings', () => {
  for (const kept of [null, 'not json', '[]', '{"size":40,"calm":"yes"}'])
    assert.deepStrictEqual(plain(open(kept).comfort), { size: 1, calm: null });
});

test('what was chosen comes back', () => {
  assert.deepStrictEqual(plain(open('{"size":1.3,"calm":true}').comfort), { size: 1.3, calm: true });
});

test('animations follow the computer until the person chooses', () => {
  assert.strictEqual(open(null, true).calmMotion(), true);
  assert.strictEqual(open(null, false).calmMotion(), false);
  assert.strictEqual(open('{"calm":false}', true).calmMotion(), false);
  assert.strictEqual(open('{"calm":true}', false).calmMotion(), true);
});
