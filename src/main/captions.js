'use strict';
// Saves captions as a file of their own, where the user says.
const { app, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { freeName } = require('./export-files');

// Gives the file's name, or null if the user changed their mind.
async function saveCaptions(win, text, name) {
  const plain = name.replace(/[<>:"/\\|?*]/g, '-'); // not allowed in file names
  const res = await dialog.showSaveDialog(win, {
    title: 'Save the captions',
    defaultPath: freeName(app.getPath('videos'), plain, 'srt'),
    filters: [{ name: 'Captions', extensions: ['srt'] }],
  });
  if (res.canceled || !res.filePath) return null;
  await fs.promises.writeFile(res.filePath, text);
  return path.basename(res.filePath);
}

const registerCaptions = (ipcMain, getWin) =>
  ipcMain.handle('captions:save', (e, text, name) => saveCaptions(getWin(), text, name));

module.exports = { registerCaptions };
