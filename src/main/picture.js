'use strict';
// A single picture from the preview: saved where the user says, or copied.
const { app, clipboard, ClipboardItem, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { freeName } = require('./export-files');

let folder = null; // where the last one went

// Gives the file's name, or null if the user changed their mind.
async function savePicture(win, png, name) {
  const plain = name.replace(/[<>:"/\\|?*]/g, '-'); // not allowed in file names
  const res = await dialog.showSaveDialog(win, {
    title: 'Save this picture',
    defaultPath: freeName(folder || app.getPath('pictures'), plain, 'png'),
    filters: [{ name: 'PNG picture', extensions: ['png'] }],
  });
  if (res.canceled || !res.filePath) return null;
  await fs.promises.writeFile(res.filePath, png);
  folder = path.dirname(res.filePath);
  return path.basename(res.filePath);
}

const copyPicture = (png) =>
  clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);

function registerPicture(ipcMain, getWin) {
  ipcMain.handle('picture:save', (e, png, name) => savePicture(getWin(), png, name));
  ipcMain.handle('picture:copy', (e, png) => copyPicture(png));
}

module.exports = { registerPicture };
