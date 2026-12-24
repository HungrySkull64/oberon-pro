'use strict';
// WaveCut Pro: the app process. It starts the app and connects the window's
// requests to the modules in src/main/:
//   window.js   the editor window
//   guard.js    what that window may never do
//   media.js    the Import dialog
//   project.js  project files: dialogs, recent ones, unsaved work
//   collect.js  copying a project with its media into one folder
//   file-type.js  opening projects with a double-click in Windows
//   export.js   saving a finished video: Save dialog, unfinished files
//   picture.js  saving or copying one picture from the preview
//   recordings.js  recording a voice, a camera or the screen
//   words.js    speech recognition, for Touch up
//   subject.js  finding and following a subject, for Isolate
//   light-copies.js  lighter copies of heavy videos, for the preview
//   driftwave.js  playing clips in the Driftwave player, and asking what it plays
//   engine.js   loading the Rust engine (used by the window's preload)
//   ffmpeg.js   finding the FFmpeg program
// The Rust engine itself runs in the window's preload (src/preload.js).
const { app, ipcMain } = require('electron');
const path = require('path');

// Settings, layouts, recent projects and safety copies stay in the folder they
// had before the app's name became one word ("Wave Cut Pro" up to 0.8.0),
// unless a folder is given with --user-data-dir (the app tests do that).
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Wave Cut Pro'));
}
const { createWindow, getWin, focusWindow } = require('./main/window');
const { pickMedia } = require('./main/media');
const { registerExport } = require('./main/export');
const { registerCaptions } = require('./main/captions');
const { registerCollect } = require('./main/collect');
const { registerFileType } = require('./main/file-type');
const { registerLookFile } = require('./main/look-file');
const { registerPicture } = require('./main/picture');
const { registerRecordings } = require('./main/recordings');
const { registerWords } = require('./main/words');
const { registerSubject } = require('./main/subject');
const { registerLightCopies } = require('./main/light-copies');
const { registerDriftwave } = require('./main/driftwave');
const { registerProject, noteStartFile, openFromOutside } = require('./main/project');

ipcMain.handle('media:pick', () => pickMedia(getWin()));
registerExport(ipcMain, getWin);
registerCollect(ipcMain, getWin);
registerPicture(ipcMain, getWin);
registerLookFile(ipcMain, getWin);
registerCaptions(ipcMain, getWin);
registerProject(ipcMain, getWin);
registerRecordings(ipcMain);
registerWords(ipcMain);
registerSubject(ipcMain);
registerLightCopies(ipcMain);
registerDriftwave(ipcMain, getWin);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (e, argv, cwd) => {
    focusWindow();
    openFromOutside(getWin(), argv, cwd);
  });
  // Double-clicking a project starts the app in that project's folder, where Windows
  // would also look for programs and libraries: note the project, then leave.
  noteStartFile();
  process.chdir(path.dirname(process.execPath));
  registerFileType(ipcMain, app);
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
