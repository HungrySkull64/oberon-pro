'use strict';
// Recording a voice: where the files go, and asking a Mac for its microphone.
const { app, systemPreferences } = require('electron');
const path = require('path');
const { newVoiceFile } = require('./voice-file');

function registerRecordings(ipcMain) {
  // Windows asks by itself, or has it in its settings.
  ipcMain.handle('voice:allowed', () =>
    process.platform === 'darwin' ? systemPreferences.askForMediaAccess('microphone') : true,
  );
  ipcMain.handle('voice:new-file', () => newVoiceFile(path.join(app.getPath('documents'), 'WaveCut Pro Recordings')));
}

module.exports = { registerRecordings };
