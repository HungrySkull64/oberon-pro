'use strict';
// The app's side of projects: the dialogs, the recent list, the safety copy of
// unsaved work, and asking before the window closes. The files themselves are
// in project-files.js.
const { app, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { MEDIA_EXT } = require('./media');
const { stopCollecting } = require('./collect');
const files = require('./project-files');

const RECENT_MAX = 8;
const HEARD_WITHIN = 8000; // ms the window gets to answer before it is taken to be stuck
const FILTERS = [{ name: 'WaveCut Pro project', extensions: [files.PROJECT_EXT] }];

const inAppData = (name) => path.join(app.getPath('userData'), name);
const recentFile = () => inAppData('recent-projects.json');
const backupFile = () => inAppData('unsaved-work.json');

// ---------- Recent projects ----------

function recentPaths() {
  try {
    const list = JSON.parse(fs.readFileSync(recentFile(), 'utf8'));
    return Array.isArray(list) ? list.filter((f) => typeof f === 'string') : [];
  } catch {
    return []; // none yet
  }
}

function addRecent(file) {
  const list = [file, ...recentPaths().filter((f) => f !== file)].slice(0, RECENT_MAX);
  try {
    files.writeSafely(recentFile(), JSON.stringify(list));
  } catch {
    // Only the list suffers; the project itself is fine.
  }
}

const recentProjects = () =>
  recentPaths()
    .filter((f) => fs.existsSync(f))
    .map((file) => ({ file, name: files.projectName(file) }));

// Where dialogs start: beside the last project.
const projectsFolder = () => {
  const [last] = recentProjects();
  return last ? path.dirname(last.file) : app.getPath('documents');
};

// ---------- Dialogs ----------

async function askOpen(win) {
  const res = await dialog.showOpenDialog(win, {
    title: 'Open project',
    defaultPath: projectsFolder(),
    properties: ['openFile'],
    filters: FILTERS,
  });
  return res.canceled ? null : res.filePaths[0] || null;
}

async function askSave(win, file, name) {
  const res = await dialog.showSaveDialog(win, {
    title: 'Save project',
    defaultPath: file || path.join(projectsFolder(), `${name}.${files.PROJECT_EXT}`),
    filters: FILTERS,
  });
  if (res.canceled || !res.filePath) return null;
  const ending = `.${files.PROJECT_EXT}`;
  if (res.filePath.toLowerCase().endsWith(ending)) return res.filePath;
  // Adding the ending may land on a file the dialog didn't ask about.
  const full = res.filePath + ending;
  return fs.existsSync(full) && !(await askReplace(win, full)) ? null : full;
}

async function askReplace(win, file) {
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['Replace', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    message: `${path.basename(file)} is already there. Replace it?`,
  });
  return response === 0;
}

async function askUnsaved(win, name) {
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Save', "Don't save", 'Cancel'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
    message: `Save your changes to "${name}"?`,
    detail: "If you don't save, they are lost.",
  });
  return ['save', 'discard', 'cancel'][response];
}

async function askDelete(win, name) {
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Delete', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
    message: `Delete the sequence "${name}"?`,
    detail: "This can't be undone. Your media files stay where they are.",
  });
  return response === 0;
}

// Asks where a media file is now. `others` are more names to look for beside it.
async function findMedia(win, name, others) {
  const res = await dialog.showOpenDialog(win, {
    title: `Where is ${name}?`,
    properties: ['openFile'],
    filters: [
      { name: 'Media', extensions: MEDIA_EXT },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  const file = res.canceled ? null : res.filePaths[0];
  return file ? { file, nearby: files.namesIn(path.dirname(file), others) } : null;
}

// ---------- The safety copy ----------

function keepBackup(copy) {
  if (copy) files.writeSafely(backupFile(), JSON.stringify(copy));
  else fs.rmSync(backupFile(), { force: true });
}

// Work left from a crash, if there is any and the user wants it: { file, name, data }.
async function recover(win) {
  let copy;
  try {
    copy = JSON.parse(fs.readFileSync(backupFile(), 'utf8'));
  } catch {
    return null; // the usual case: nothing was left behind
  }
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Bring it back', 'Throw it away'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    message: `WaveCut Pro closed before "${copy.name}" was saved.`,
    detail: 'Bring your work back?',
  });
  if (response === 0) return { ...copy, data: files.locateMedia(copy.data, copy.file && path.dirname(copy.file)) };
  keepBackup(null);
  return null;
}

// ---------- Closing the window ----------

let waiting = null; // runs out if the window doesn't answer

// The window knows whether there is unsaved work, so it is asked first; it
// answers with project:leave when it may close.
function guardUnsaved(win) {
  win.on('close', (e) => {
    if (e.defaultPrevented) return; // an export is still running
    e.preventDefault();
    clearTimeout(waiting);
    waiting = setTimeout(() => {
      if (!win.isDestroyed()) win.destroy(); // stuck; the safety copy is offered next time
    }, HEARD_WITHIN);
    win.webContents.send('project:closing');
  });
}

function registerProject(ipcMain, getWin) {
  ipcMain.handle('project:ask-open', () => askOpen(getWin()));
  ipcMain.handle('project:ask-save', (e, file, name) => askSave(getWin(), file, name));
  ipcMain.handle('project:ask-unsaved', (e, name) => askUnsaved(getWin(), name));
  ipcMain.handle('project:ask-delete', (e, name) => askDelete(getWin(), name));
  ipcMain.handle('project:find-media', (e, name, others) => findMedia(getWin(), name, others));
  ipcMain.handle('project:problem', (e, message, detail) =>
    dialog.showMessageBox(getWin(), { type: 'error', message, detail }),
  );
  ipcMain.handle('project:read', (e, file) => {
    const data = files.readProject(file);
    addRecent(file);
    return { name: files.projectName(file), data };
  });
  ipcMain.handle('project:write', (e, file, data) => {
    files.writeProject(file, data);
    addRecent(file);
    return { name: files.projectName(file) };
  });
  ipcMain.handle('project:recent', recentProjects);
  ipcMain.handle('project:backup', (e, copy) => keepBackup(copy));
  ipcMain.handle('project:recover', () => recover(getWin()));
  ipcMain.handle('project:start-file', () => files.projectIn(process.argv, process.cwd()));
  ipcMain.on('project:heard', () => clearTimeout(waiting));
  ipcMain.on('project:leave', async () => {
    await stopCollecting();
    getWin()?.destroy();
  });
}

// The app was started again with a project while already running.
function openFromOutside(win, argv, cwd) {
  const file = files.projectIn(argv, cwd);
  if (win && file) win.webContents.send('project:open', file);
}

module.exports = { registerProject, guardUnsaved, openFromOutside };
