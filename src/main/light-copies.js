'use strict';
// Light copies of heavy videos, which the preview uses in their place. They are
// kept on this computer, outside projects. The window asks for one at a time.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { ffmpegPath } = require('./ffmpeg');
const { copyName, copyFiles, listCopies, makeRoom, removeCopy } = require('./light-copy-files');
const { makeCopy } = require('./light-copy-maker');

let current = null; // { name, copy } being made
const inUse = new Set(); // names of those this window was given

// A folder for big files that can be made again. Not with the settings on Windows, which
// may be copied between computers.
function bigFilesFolder(name) {
  const local = process.platform === 'win32' && !app.commandLine.hasSwitch('user-data-dir') && process.env.LOCALAPPDATA;
  return path.join(local ? path.join(local, 'Oberon Pro') : app.getPath('userData'), name);
}
const copiesFolder = () => bigFilesFolder('Light copies');

// Up to 1.0.1 they were in a folder with the app's old name. They are big, so they
// move along instead of being made again.
function bringOldCopies() {
  const now = copiesFolder();
  const before = path.join(path.dirname(now), '..', 'WaveCut Pro', 'Light copies');
  if (path.basename(path.dirname(now)) !== 'Oberon Pro' || !fs.existsSync(before) || fs.existsSync(now)) return;
  try {
    fs.mkdirSync(path.dirname(now), { recursive: true });
    fs.renameSync(before, now);
    fs.rmdirSync(path.dirname(before));
  } catch {
    // In use by the old app: new ones are made here when needed.
  }
}

function stopCopy() {
  current?.copy.stop();
  current = null;
}

// Gives the copy's path, or null when it was stopped. Rejects when it can't be made.
async function copyOf(file, video, progress) {
  const before = current?.copy.done;
  stopCopy();
  await before?.catch(() => {}); // it still tidies up
  const folder = copiesFolder();
  fs.mkdirSync(folder, { recursive: true });
  const name = copyName(file, fs.statSync(file), video.deep);
  const files = copyFiles(folder, name);
  inUse.add(name);
  if (fs.existsSync(files.done)) {
    const now = new Date();
    fs.utimesSync(files.done, now, now);
    return files.done;
  }
  const mayGoOn = () => makeRoom(folder, inUse);
  const copy = makeCopy({ ffmpeg: ffmpegPath(), file, video, files, progress, mayGoOn });
  const mine = { name, copy };
  current = mine;
  try {
    return (await copy.done) ? files.done : null;
  } finally {
    if (current === mine) current = null;
  }
}

const bytesUsed = () => listCopies(copiesFolder()).reduce((n, c) => n + c.bytes, 0);

function deleteCopies() {
  stopCopy();
  inUse.clear();
  const folder = copiesFolder();
  for (const { name } of listCopies(folder)) removeCopy(folder, name);
}

function registerLightCopies(ipcMain) {
  bringOldCopies();
  ipcMain.handle('light-copy:make', (e, file, video) =>
    copyOf(file, video, (p) => {
      if (!e.sender.isDestroyed()) e.sender.send('light-copy:progress', file, p);
    }),
  );
  ipcMain.on('light-copy:stop', stopCopy);
  ipcMain.handle('light-copy:bytes', bytesUsed);
  ipcMain.handle('light-copy:delete', deleteCopies);
  app.on('will-quit', stopCopy);
}

module.exports = { bigFilesFolder, registerLightCopies };
