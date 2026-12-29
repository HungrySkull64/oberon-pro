'use strict';
// Work that many calls ask for at once (atMostEvery in src/app/core/helpers.js).
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

test('the first call works at once, and a rush of them just once more', () => {
  const timers = [];
  const w = load('core/helpers.js', ['atMostEvery'], { window: {}, setTimeout: (job) => timers.push(job) });
  let done = 0;
  const ask = w.atMostEvery(250, () => done++);
  ask();
  assert.strictEqual(done, 1);
  for (let i = 0; i < 300; i++) ask();
  assert.strictEqual(done, 1, 'not while it rests');
  timers.shift()();
  assert.strictEqual(done, 2, 'the last ones are not forgotten');
  timers.shift()();
  assert.strictEqual(done, 2, 'nobody asked');
  ask();
  assert.strictEqual(done, 3, 'at once again');
});
