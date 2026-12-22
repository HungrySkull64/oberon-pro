'use strict';
// The app's side of an export: the Save dialog, the unfinished file, keeping the
// computer awake, and asking before quitting halfway.
const { app, dialog, powerSaveBlocker, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { partPath, freeName, samePath } = require('./export-files');

let folder = null; // where the last export went
let chosen = null; // the path picked in the Save dialog
let job = null; // { file, part, sound, awake }
let last = null; // the newest finished export
let quitting = false;

async function chooseFile(win, { name, ext }) {
  const res = await dialog.showSaveDialog(win, {
    title: 'Export',
    defaultPath: freeName(folder || app.getPath('videos'), name, ext),
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
  });
  if (res.canceled || !res.filePath) return null;
  chosen = path.extname(res.filePath).toLowerCase() === `.${ext}` ? res.filePath : `${res.filePath}.${ext}`;
  // Adding the ending may land on a file the dialog didn't ask about.
  if (chosen !== res.filePath && fs.existsSync(chosen))
    chosen = freeName(path.dirname(chosen), path.basename(chosen, `.${ext}`), ext);
  folder = path.dirname(chosen);
  return chosen;
}

// Starts writing to the chosen file. `sources` are the files the edit uses.
function beginExport(win, sources) {
  if (job) throw new Error('An export is already running');
  if (!chosen) throw new Error('No file chosen');
  if (sources.some((s) => samePath(s, chosen))) throw new Error('That file is used in your edit. Pick another name.');
  const missing = sources.find((s) => !fs.existsSync(s));
  if (missing) throw new Error(`${path.basename(missing)} is missing. Was it moved or renamed?`);
  job = {
    file: chosen,
    part: partPath(chosen),
    sound: path.join(app.getPath('temp'), `wavecut-export-${process.pid}.f32`),
    awake: powerSaveBlocker.start('prevent-app-suspension'),
  };
  return { part: job.part, sound: job.sound };
}

function endExport(win, ok) {
  if (!job) return null;
  const j = job;
  job = null;
  powerSaveBlocker.stop(j.awake);
  win.setProgressBar(-1);
  try {
    fs.rmSync(j.sound, { force: true });
    if (ok) fs.renameSync(j.part, j.file);
    else fs.rmSync(j.part, { force: true, maxRetries: 5 });
  } finally {
    // Closing again, not destroying, so unsaved work is still asked about.
    if (quitting) setImmediate(() => win.close());
    quitting = false;
  }
  if (!ok) return null;
  last = j.file;
  return { file: j.file, name: path.basename(j.file), bytes: fs.statSync(j.file).size };
}

// Closing the window halfway: ask, then let the export stop cleanly first.
function guardClose(win) {
  win.on('close', (e) => {
    if (!job || quitting) return;
    e.preventDefault();
    const pick = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['Keep exporting', 'Stop and quit'],
      defaultId: 0,
      cancelId: 0,
      message: 'Your video is still exporting.',
      detail: "If you quit now, it won't be saved.",
    });
    if (pick !== 1) return;
    if (!job) {
      setImmediate(() => win.close());
      return;
    } // it finished while we asked
    quitting = true;
    win.webContents.send('export:stop');
    setTimeout(() => {
      if (job && !win.isDestroyed()) win.destroy();
    }, 5000);
  });
}

function registerExport(ipcMain, getWin) {
  ipcMain.handle('export:choose', (e, o) => chooseFile(getWin(), o));
  ipcMain.handle('export:begin', (e, sources) => beginExport(getWin(), sources));
  ipcMain.handle('export:end', (e, ok) => endExport(getWin(), ok));
  ipcMain.on('export:progress', (e, p) => {
    if (job && getWin()) getWin().setProgressBar(p);
  });
  ipcMain.on('export:show', () => {
    if (last) shell.showItemInFolder(last);
  });
  ipcMain.on('export:play', () => {
    if (last) shell.openPath(last);
  });
}

module.exports = { registerExport, guardClose };
