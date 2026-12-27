'use strict';
// The app's side of an export: where it goes, the unfinished file, keeping the
// computer awake, and asking before quitting halfway.
const { app, dialog, powerSaveBlocker, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { partPath, exportPlace } = require('./export-files');

let job = null; // { wanted, part, sound, awake, by }, `by` the page that makes it
let last = null; // the newest finished export
let quitting = false;

const placeFor = (wanted) => exportPlace(wanted, app.getPath('videos'));

// Gives the picked folder, or null if the user changed their mind.
async function askFolder(win, current) {
  const res = await dialog.showOpenDialog(win, {
    title: 'Where should your exports go?',
    buttonLabel: 'Export here',
    defaultPath: current,
    properties: ['openDirectory', 'createDirectory'],
  });
  return res.canceled ? null : res.filePaths[0] || null;
}

// Starts writing to `wanted`, a { folder, name, ext }. `sources` are the files
// the edit uses. `by`: the page that asks.
function beginExport(by, wanted, sources) {
  if (job) throw new Error('An export is already running');
  // Never quietly somewhere else than the window said.
  if (!fs.existsSync(wanted.folder)) throw new Error(`${wanted.folder} can't be found. Pick another folder.`);
  const missing = sources.find((s) => !fs.existsSync(s));
  if (missing) throw new Error(`${path.basename(missing)} is missing. Was it moved or renamed?`);
  job = {
    wanted,
    part: partPath(path.join(wanted.folder, placeFor(wanted).file)),
    sound: path.join(app.getPath('temp'), `oberon-export-${process.pid}.f32`),
    awake: powerSaveBlocker.start('prevent-app-suspension'),
    by,
  };
  return { part: job.part, sound: job.sound };
}

function endExport(win, ok) {
  if (!job) return null;
  const j = job;
  let file = null;
  job = null;
  powerSaveBlocker.stop(j.awake);
  const open = !!win && !win.isDestroyed();
  if (open) win.setProgressBar(-1);
  try {
    fs.rmSync(j.sound, { force: true });
    if (ok) {
      // Named again now: another file may have taken the name in the meantime.
      file = path.join(j.wanted.folder, placeFor(j.wanted).file);
      fs.renameSync(j.part, file);
    } else fs.rmSync(j.part, { force: true, maxRetries: 5 });
  } finally {
    // Closing again, not destroying, so unsaved work is still asked about.
    if (quitting && open) setImmediate(() => win.close());
    quitting = false;
  }
  if (!ok) return null;
  last = file;
  return { file, name: path.basename(file), bytes: fs.statSync(file).size };
}

// The page making an export is gone: what it left goes too.
function dropExport(by, win) {
  if (job?.by !== by) return;
  try {
    endExport(win, false);
  } catch {
    // Still being let go of: the unfinished file stays, under its own name.
  }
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
    if (!job.by.isDestroyed()) job.by.send('export:stop');
    setTimeout(() => {
      if (job && !win.isDestroyed()) win.destroy();
    }, 5000);
  });
}

function registerExport(ipcMain, getWin) {
  ipcMain.handle('export:place', (e, wanted) => placeFor(wanted));
  ipcMain.handle('export:ask-folder', (e, current) => askFolder(getWin(), current));
  ipcMain.handle('export:begin', (e, wanted, sources) => beginExport(e.sender, wanted, sources));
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

module.exports = { registerExport, guardClose, dropExport };
