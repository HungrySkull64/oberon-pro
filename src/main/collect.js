'use strict';
// The app's side of collecting a project into one folder: asking where, how far
// it is, and stopping. The copying is in collect-files.js.
const { app, dialog, shell } = require('electron');
const path = require('path');
const { placesHere } = require('./places-here');
const { planCollect, collectInto } = require('./collect-files');

let job = null; // { stop: AbortController, done: promise }
let last = null; // the newest collected project file
let picked = null; // the folder the user chose for the next copy

async function askWhere(win) {
  const res = await dialog.showOpenDialog(win, {
    title: 'Where should the new folder go?',
    buttonLabel: 'Collect here',
    defaultPath: app.getPath('documents'),
    properties: ['openDirectory', 'createDirectory'],
  });
  picked = res.canceled ? null : res.filePaths[0] || null;
  return picked;
}

// Copies everything; gives null if it was stopped.
async function collect(win, dir, name, data) {
  if (job) throw new Error('A project is already being collected');
  if (!dir || dir !== picked || name !== path.basename(name)) throw new Error('Pick where the new folder should go.');
  const stop = new AbortController();
  let shown = 0;
  const progress = (p, what) => {
    if (win.isDestroyed() || (Date.now() - shown < 100 && p < 1)) return;
    shown = Date.now();
    win.setProgressBar(p);
    win.webContents.send('collect:progress', p, what);
  };
  const copying = collectInto(dir, name, data, { signal: stop.signal, places: placesHere(), progress });
  job = { stop, done: copying.catch(() => {}) };
  try {
    const made = await copying;
    last = made.file;
    return made;
  } catch (e) {
    if (stop.signal.aborted) return null;
    throw e;
  } finally {
    job = null;
    if (!win.isDestroyed()) win.setProgressBar(-1);
  }
}

// Stops, and waits until the unfinished folder is gone.
async function stopCollecting() {
  if (!job) return;
  job.stop.abort();
  await job.done;
}

function registerCollect(ipcMain, getWin) {
  ipcMain.handle('collect:plan', (e, media) => {
    const { files, bytes, missing } = planCollect(media);
    return { files: files.length, bytes, missing: missing.length };
  });
  ipcMain.handle('collect:ask-where', () => askWhere(getWin()));
  ipcMain.handle('collect:start', (e, dir, name, data) => collect(getWin(), dir, name, data));
  ipcMain.handle('collect:stop', stopCollecting);
  ipcMain.on('collect:show', () => {
    if (last) shell.showItemInFolder(last);
  });
}

module.exports = { registerCollect, stopCollecting };
