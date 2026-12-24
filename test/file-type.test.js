'use strict';
// Opening projects with a double-click (src/main/file-type.js), with the real
// Windows registry. It only runs on the build machines, never on a person's
// computer, as it would change what they have set.
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const type = require('../src/main/file-type');

const skip = process.platform !== 'win32' || !process.env.CI;

test('turning it on, following a new copy of the app, and turning it off', { skip }, async () => {
  assert.strictEqual(await type.isOn(), false);
  await type.followApp('C:\\Old\\Oberon Pro.exe');
  assert.strictEqual(await type.isOn(), false, 'starting the app never turns it on');
  await type.turnOn('C:\\Old folder\\Oberon Pro.exe');
  assert.strictEqual(await type.readKey(type.COMMAND_KEY), '"C:\\Old folder\\Oberon Pro.exe" "%1"');
  assert.deepStrictEqual(await Promise.all(type.ENDINGS.map(type.readKey)), ['OberonPro.Project', 'OberonPro.Project']);
  await type.followApp('C:\\Nový\\Oberon Pro.exe');
  assert.strictEqual(await type.isOn(), true);
  await type.turnOff();
  assert.deepStrictEqual(
    [await type.isOn(), ...(await Promise.all(type.ENDINGS.map(type.readKey)))],
    [false, null, null],
  );
  await type.turnOff(); // twice does no harm
});

test('it goes on from WaveCut Pro, if it was on there', { skip }, async () => {
  const add = ['add', type.OLD_COMMAND_KEY, '/ve', '/d', '"C:\\Old\\WaveCut Pro.exe" "%1"', '/f'];
  execFileSync('reg.exe', add, { stdio: 'ignore' });
  await type.followApp('C:\\New\\Oberon Pro.exe');
  assert.strictEqual(await type.readKey(type.COMMAND_KEY), '"C:\\New\\Oberon Pro.exe" "%1"');
  assert.strictEqual(await type.readKey(type.OLD_COMMAND_KEY), null);
  await type.turnOff();
});
