'use strict';
// The files of prepared parts: heavy bits of the edit, made ready while it is paused so
// that they play smoothly (src/app/playback/prepare.js). They only live as long as the
// window: what a crash leaves behind is deleted the next time the app starts.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { bigFilesFolder } = require('./light-copies');

const LEAVE_FREE = 10 * 1024 ** 3; // bytes on the disk

let count = 0;
let used = false; // by this app: a second one that is only passing by leaves the files alone
const partsFolder = () => bigFilesFolder('Prepared parts');

function newFile() {
  const folder = partsFolder();
  fs.mkdirSync(folder, { recursive: true });
  const { bavail, bsize } = fs.statfsSync(folder);
  if (bavail * bsize < LEAVE_FREE) return null;
  used = true;
  return path.join(folder, `part-${++count}.mp4`);
}

// Only ever the app's own: whatever path is given, the file is looked for in the folder.
function removeParts(files) {
  for (const file of files) {
    const name = path.basename(String(file));
    if (!/^part-\d+\.mp4$/.test(name)) continue;
    try {
      fs.rmSync(path.join(partsFolder(), name), { force: true });
    } catch {
      // Still open, on Windows: it goes the next time.
    }
  }
}

function removeAll() {
  const folder = partsFolder();
  if (fs.existsSync(folder)) removeParts(fs.readdirSync(folder));
}

const statOf = (file) => fs.promises.stat(file).catch(() => null);

function registerPrepared(ipcMain) {
  ipcMain.handle('prepared:new-file', newFile);
  ipcMain.handle('prepared:bytes', async (e, file) => (await statOf(file))?.size || 0);
  ipcMain.handle('prepared:changed', (e, files) =>
    Promise.all(files.map(async (file) => (await statOf(file))?.mtimeMs || 0)),
  );
  ipcMain.handle('prepared:delete', (e, files) => removeParts(files));
  ipcMain.handle('prepared:delete-all', removeAll);
  app.on('will-quit', () => {
    if (used) removeAll();
  });
}

module.exports = { registerPrepared };
