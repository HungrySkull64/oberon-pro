'use strict';
// Wave Cut Pro: the app process. It starts the app and connects the window's
// requests to the modules in src/main/:
//   window.js   the editor window
//   media.js    the Import dialog
//   engine.js   loading the Rust engine (used by the window's preload)
//   ffmpeg.js   finding the FFmpeg program
// The Rust engine itself runs in the window's preload (src/preload.js).
const { app, ipcMain } = require('electron');
const { createWindow, getWin, focusWindow } = require('./main/window');
const { pickMedia } = require('./main/media');

ipcMain.handle('media:pick', () => pickMedia(getWin()));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', focusWindow);
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
