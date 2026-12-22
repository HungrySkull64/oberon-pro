'use strict';
// Opening projects with a double-click (src/main/file-type.js), with the real
// Windows registry. It only runs on the build machines, never on a person's
// computer, as it would change what they have set.
const test = require('node:test');
const assert = require('node:assert');
const type = require('../src/main/file-type');

const skip = process.platform !== 'win32' || !process.env.CI;

test('turning it on, following a new copy of the app, and turning it off', { skip }, async () => {
  assert.strictEqual(await type.isOn(), false);
  await type.followApp('C:\\Old\\WaveCut Pro.exe');
  assert.strictEqual(await type.isOn(), false, 'starting the app never turns it on');
  await type.turnOn('C:\\Old folder\\WaveCut Pro.exe');
  assert.strictEqual(await type.readKey(type.COMMAND_KEY), '"C:\\Old folder\\WaveCut Pro.exe" "%1"');
  assert.strictEqual(await type.readKey(type.ENDING), 'WaveCutPro.Project');
  await type.followApp('C:\\Nový\\WaveCut Pro.exe');
  assert.strictEqual(await type.isOn(), true);
  await type.turnOff();
  assert.deepStrictEqual([await type.isOn(), await type.readKey(type.ENDING)], [false, null]);
  await type.turnOff(); // twice does no harm
});
