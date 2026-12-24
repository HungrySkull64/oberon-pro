'use strict';
// Telling the first time the app is ever opened from all others (src/main/first-time.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isFirstTime } = require('../src/main/first-time');

const newFolder = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-time-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  return dir;
};

test('only the very first time counts', (t) => {
  const settings = path.join(newFolder(t), 'not there yet');
  assert.deepStrictEqual([isFirstTime(settings), isFirstTime(settings), isFirstTime(settings)], [true, false, false]);
});

test('someone who had an older version is not new', (t) => {
  const settings = newFolder(t);
  fs.mkdirSync(path.join(settings, 'Local Storage'));
  assert.strictEqual(isFirstTime(settings), false);
});
