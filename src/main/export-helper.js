'use strict';
// Exporting while the person keeps editing. The export runs in a second window that never
// shows: the same page, holding a copy of the project as it was, in a process of its own, so
// neither can hold up or change the other. In the page: app/export/background.js (the
// editor's side) and app/export/helper.js (the hidden window's).
const { BrowserWindow } = require('electron');
const path = require('path');
const { dropExport } = require('./export');
const { guardWindow } = require('./guard');

let helper = null; // { win, page, order, taken }

function openHelper(order, editor) {
  if (helper) throw new Error('An export is already running');
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      additionalArguments: ['--export-helper'], // tells preload.js which of the two it is in
      // Kept apart from the editor: its own process, and none of its settings to change.
      partition: 'export-helper',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false, // it runs the engine, like the editor
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  helper = { win, page: win.webContents, order, taken: false };
  const { session } = win.webContents;
  session.setSpellCheckerEnabled(false); // or it fetches dictionaries (window.js)
  session.setSpellCheckerLanguages([]);
  guardWindow(win);
  win.webContents.on('render-process-gone', () => {
    if (helper?.win !== win) return;
    closeHelper(editor);
    tellEditor(editor, { stage: 'failed', error: 'The export stopped unexpectedly. Your edit is fine.' });
  });
  win.loadFile(path.join(__dirname, '..', 'index.html'));
}

// Also takes away what it hadn't finished.
function closeHelper(editor) {
  if (!helper) return;
  const { win, page } = helper;
  helper = null;
  if (!win.isDestroyed()) win.destroy();
  dropExport(page, editor);
}

function tellEditor(editor, news) {
  if (editor && !editor.isDestroyed()) editor.webContents.send('background:news', news);
}

function stopHelper(editor) {
  if (!helper) return;
  if (helper.taken) {
    helper.page.send('export:stop');
    return;
  }
  closeHelper(editor); // it was still starting
  tellEditor(editor, { stage: 'stopped' });
}

function registerExportHelper(ipcMain, getWin) {
  const fromHelper = (e) => !!helper && e.sender === helper.page;
  ipcMain.handle('background:start', (e, order) => openHelper(order, getWin()));
  ipcMain.on('background:stop', () => stopHelper(getWin()));
  ipcMain.handle('background:order', (e) => {
    if (!fromHelper(e)) throw new Error('This window does not export');
    helper.taken = true;
    return helper.order;
  });
  ipcMain.on('background:tell', (e, news) => {
    if (!fromHelper(e)) return;
    if (news.stage !== 'busy') closeHelper(getWin());
    tellEditor(getWin(), news);
  });
}

module.exports = { registerExportHelper, closeHelper };
