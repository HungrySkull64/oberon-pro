'use strict';
// The editor window: its size, look and the page it loads.
const { BrowserWindow } = require('electron');
const path = require('path');
const { guardClose } = require('./export');
const { guardWindow } = require('./guard');
const { guardUnsaved } = require('./project');

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#0b0b12',
    title: 'WaveCut Pro',
    icon: path.join(__dirname, '..', 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // The preview runs the native engine in the window's preload (see preload.js).
      sandbox: false,
      // It would fetch its dictionaries from the internet.
      spellcheck: false,
      // Exports keep their speed while the window is minimised.
      backgroundThrottling: false,
    },
  });
  win.removeMenu();
  guardWindow(win);
  guardClose(win);
  guardUnsaved(win);
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, '..', 'index.html'));
  win.on('closed', () => {
    win = null;
  });
  return win;
}

const getWin = () => win;

function focusWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
}

module.exports = { createWindow, getWin, focusWindow };
