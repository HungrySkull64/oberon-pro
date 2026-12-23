'use strict';
// A project opened from Windows while the app is running or still starting
// (src/main/project.js).
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { registerProject, openFromOutside } = require('../src/main/project');

test('a project opened while the app is starting waits until the window is ready', () => {
  const answers = {};
  const ipcMain = { handle: (name, answer) => (answers[name] = answer), on: () => {} };
  const sent = [];
  const win = { webContents: { send: (name, file) => sent.push([name, file]) } };
  registerProject(ipcMain, () => win);
  const open = (name) => openFromOutside(win, ['WaveCut Pro.exe', name], __dirname);

  open('early.wavecut');
  assert.deepStrictEqual(sent, [], 'the window would not hear it yet');
  assert.strictEqual(answers['project:start-file'](), path.join(__dirname, 'early.wavecut'));

  open('late.wavecut');
  openFromOutside(win, ['WaveCut Pro.exe'], __dirname);
  assert.deepStrictEqual(sent, [['project:open', path.join(__dirname, 'late.wavecut')]]);
});
