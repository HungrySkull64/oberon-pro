'use strict';
// Saves a grade as a look file (.cube), where the user says.
const { app, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { freeName, plainName } = require('./export-files');

// Gives the file's name, or null if the user changed their mind.
async function saveLook(win, text, name) {
  const res = await dialog.showSaveDialog(win, {
    title: 'Save the look',
    defaultPath: freeName(app.getPath('documents'), plainName(name), 'cube'),
    filters: [{ name: 'Look file', extensions: ['cube'] }],
  });
  if (res.canceled || !res.filePath) return null;
  await fs.promises.writeFile(res.filePath, text);
  return path.basename(res.filePath);
}

const registerLookFile = (ipcMain, getWin) =>
  ipcMain.handle('look:save', (e, text, name) => saveLook(getWin(), text, name));

module.exports = { registerLookFile };
