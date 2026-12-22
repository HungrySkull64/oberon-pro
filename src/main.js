'use strict';
// Wave Cut Pro: the app process. It starts the app and connects the window's
// requests to the modules in src/main/:
//   window.js   the editor window
//   media.js    the Import dialog
//   project.js  project files: dialogs, recent ones, unsaved work
//   export.js   saving a finished video: Save dialog, unfinished files
//   picture.js  saving or copying one picture from the preview
//   voice.js    recording a voice
//   words.js    speech recognition, for Touch up
//   engine.js   loading the Rust engine (used by the window's preload)
//   ffmpeg.js   finding the FFmpeg program
// The Rust engine itself runs in the window's preload (src/preload.js).
const { app, ipcMain } = require('electron');
const { createWindow, getWin, focusWindow } = require('./main/window');
const { pickMedia } = require('./main/media');
const { registerExport } = require('./main/export');
const { registerPicture } = require('./main/picture');
const { registerVoice } = require('./main/voice');
const { registerWords } = require('./main/words');
const { registerProject, openFromOutside } = require('./main/project');

ipcMain.handle('media:pick', () => pickMedia(getWin()));
registerExport(ipcMain, getWin);
registerPicture(ipcMain, getWin);
registerProject(ipcMain, getWin);
registerVoice(ipcMain);
registerWords(ipcMain);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (e, argv, cwd) => {
    focusWindow();
    openFromOutside(getWin(), argv, cwd);
  });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
