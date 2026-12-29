'use strict';
// The app's side of projects: the dialogs, the recent list, the safety copy of
// unsaved work, and asking before the window closes. The files themselves are
// in project-files.js.
const { app, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { MEDIA_EXT } = require('./media-kinds');
const { stopCollecting } = require('./collect');
const { computersIn } = require('./network-places');
const { placesHere } = require('./places-here');
const files = require('./project-files');

const RECENT_MAX = 8;
const HEARD_WITHIN = 8000; // ms the window gets to answer before it is taken to be stuck
const filters = (extensions) => [{ name: 'Oberon Pro project', extensions }];

const inAppData = (name) => path.join(app.getPath('userData'), name);
const recentFile = () => inAppData('recent-projects.json');
const backupFile = () => inAppData('unsaved-work.json');
const computersFile = () => inAppData('known-computers.json');

// ---------- Recent projects ----------

function readList(file) {
  try {
    const list = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
  } catch {
    return []; // none yet
  }
}
const recentPaths = () => readList(recentFile());

let openedLast = null; // since the app started

function addRecent(file) {
  openedLast = file;
  const list = [file, ...recentPaths().filter((f) => f !== file)].slice(0, RECENT_MAX);
  try {
    files.writeSafely(recentFile(), JSON.stringify(list));
  } catch {
    // Only the list suffers; the project itself is fine.
  }
}

// Those that are still there: [{ file, name, folder, saved }], `saved` in ms.
async function recentProjects() {
  const looked = recentPaths().map(async (file) => {
    const there = await fs.promises.stat(file).catch(() => null);
    const folder = path.basename(path.dirname(file));
    return there && { file, name: files.projectName(file), folder, saved: there.mtimeMs };
  });
  return (await Promise.all(looked)).filter(Boolean);
}

// Where dialogs start: beside the last project.
const projectsFolder = () => {
  const last = recentPaths().find((f) => fs.existsSync(f));
  return last ? path.dirname(last) : app.getPath('documents');
};

// ---------- Dialogs ----------

async function askOpen(win) {
  const res = await dialog.showOpenDialog(win, {
    title: 'Open project',
    defaultPath: projectsFolder(),
    properties: ['openFile'],
    filters: filters(files.PROJECT_EXTS),
  });
  return res.canceled ? null : res.filePaths[0] || null;
}

// Always with the ending of now, also for a project that has the older one.
async function askSave(win, file, name) {
  const folder = file ? path.dirname(file) : projectsFolder();
  const res = await dialog.showSaveDialog(win, {
    title: 'Save project',
    defaultPath: path.join(folder, `${file ? files.projectName(file) : name}.${files.PROJECT_EXT}`),
    filters: filters([files.PROJECT_EXT]),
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

async function askBringBack(win, name) {
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Bring it back', 'Throw it away'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    message: `Oberon Pro closed before "${name}" was saved.`,
    detail: 'Bring your work back?',
  });
  return response === 0;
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

// ---------- Reading and writing ----------

// The projects the window may write to: those the user opened or picked a place for.
const mine = new Set();

// Before anything looks for files on another computer (network-places.js says why),
// asks whether the user knows it. A yes is remembered.
async function mayConnect(win, name, computers) {
  const known = readList(computersFile());
  const news = computers.filter((c) => !known.includes(c));
  if (!news.length) return true;
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['Connect and open', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
    message: `"${name}" uses files on another computer: ${news.join(', ')}`,
    detail: 'Opening it connects to that computer and signs you in there. Only go on if you know it.',
  });
  if (response !== 0) return false;
  files.writeSafely(computersFile(), JSON.stringify([...known, ...news]));
  return true;
}

// Gives { name, data }, or null if the user would rather not.
async function readProject(win, file) {
  const name = files.projectName(file);
  const data = files.parseProject(file);
  if (!(await mayConnect(win, name, computersIn(data, file)))) return null;
  addRecent(file);
  mine.add(file);
  return { name, data: files.locateMedia(data, path.dirname(file), placesHere()) };
}

function writeProject(file, data) {
  if (!mine.has(file)) throw new Error('Pick where to save this project first.');
  files.writeProject(file, data, placesHere());
  addRecent(file);
  return { name: files.projectName(file) };
}

async function pickSave(win, was, name) {
  const file = await askSave(win, was, name);
  if (file) mine.add(file);
  return file;
}

// ---------- The safety copy ----------

function keepBackup(copy) {
  if (copy) files.writeSafely(backupFile(), JSON.stringify(copy));
  else fs.rmSync(backupFile(), { force: true });
}

// Work left from a crash, if there is any and the user wants it: { file, name, data }.
let isWanted = false; // the window stopped and is opened again: no need to ask
function bringBackWork(unasked) {
  isWanted = unasked;
  startFile = openedLast;
}

async function recover(win) {
  const unasked = isWanted;
  isWanted = false;
  let copy;
  try {
    copy = JSON.parse(fs.readFileSync(backupFile(), 'utf8'));
  } catch {
    return null; // the usual case: nothing was left behind
  }
  if (unasked || (await askBringBack(win, copy.name))) {
    if (copy.file) mine.add(copy.file);
    const dir = copy.file && path.dirname(copy.file);
    return { ...copy, data: files.locateMedia(copy.data, dir, placesHere()) };
  }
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
    if (win.webContents.isCrashed()) return; // nobody to ask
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
  ipcMain.handle('project:ask-save', (e, file, name) => pickSave(getWin(), file, name));
  ipcMain.handle('project:ask-unsaved', (e, name) => askUnsaved(getWin(), name));
  ipcMain.handle('project:ask-delete', (e, name) => askDelete(getWin(), name));
  ipcMain.handle('project:find-media', (e, name, others) => findMedia(getWin(), name, others));
  ipcMain.handle('project:problem', (e, message, detail) =>
    dialog.showMessageBox(getWin(), { type: 'error', message, detail }),
  );
  ipcMain.handle('project:read', (e, file) => readProject(getWin(), file));
  ipcMain.handle('project:write', (e, file, data) => writeProject(file, data));
  ipcMain.handle('project:recent', recentProjects);
  ipcMain.handle('project:backup', (e, copy) => keepBackup(copy));
  ipcMain.handle('project:recover', () => recover(getWin()));
  ipcMain.handle('project:start-file', () => {
    askedForStart = true;
    return startFile;
  });
  ipcMain.on('project:heard', () => clearTimeout(waiting));
  ipcMain.on('project:leave', async () => {
    await stopCollecting();
    getWin()?.destroy();
  });
}

// The project the app was started with, if any. Before the app leaves the folder it was
// started in, as the path may be seen from there.
let startFile = null;
let askedForStart = false; // the window asks when it is ready for a project
function noteStartFile() {
  startFile = files.projectIn(process.argv, process.cwd());
}

// The app was started again with a project while already running, or while still starting.
function openFromOutside(win, argv, cwd) {
  const file = files.projectIn(argv, cwd);
  if (!file) return;
  if (!askedForStart) startFile = file;
  else if (win) win.webContents.send('project:open', file);
}

module.exports = { registerProject, guardUnsaved, bringBackWork, noteStartFile, openFromOutside };
