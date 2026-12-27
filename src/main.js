'use strict';
// Oberon Pro: the app process. It starts the app and connects the window's
// requests to the modules in src/main/:
//   window.js   the editor window
//   guard.js    what that window may never do
//   first-time.js  whether the app was ever opened before
//   media.js    the Import dialog
//   project.js  project files: dialogs, recent ones, unsaved work
//   collect.js  copying a project with its media into one folder
//   file-type.js  opening projects with a double-click in Windows
//   export.js   saving a finished video: Save dialog, unfinished files
//   export-helper.js  exporting in a hidden window while the person edits
//   picture.js  saving or copying one picture from the preview
//   recordings.js  recording a voice, a camera or the screen
//   words.js    speech recognition, for Touch up
//   subject.js  finding and following a subject, for Isolate
//   light-copies.js  lighter copies of heavy videos, for the preview
//   prepared.js  heavy parts of the edit made ready, for the preview
//   speed-check.js  test videos for timing the app, and what computer this is
//   driftwave.js  playing clips in the Driftwave player, and asking what it plays
//   engine.js   loading the Rust engine (used by the window's preload)
//   ffmpeg.js   finding the FFmpeg program
// The Rust engine itself runs in the window's preload (src/preload.js).
const { app, ipcMain } = require('electron');
const path = require('path');

// Settings, layouts, recent projects and safety copies stay in the folder they
// had under the app's first name, "Wave Cut Pro", so nobody loses them. The names
// settings have in the window start with "wavecut." for the same reason. A folder
// given with --user-data-dir goes first (the app tests do that).
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Wave Cut Pro'));
}
const { createWindow, getWin, focusWindow } = require('./main/window');
const { isFirstTime } = require('./main/first-time');
const { pickMedia } = require('./main/media');
const { registerExport } = require('./main/export');
const { registerExportHelper } = require('./main/export-helper');
const { registerCaptions } = require('./main/captions');
const { registerCollect } = require('./main/collect');
const { registerFileType } = require('./main/file-type');
const { registerLookFile } = require('./main/look-file');
const { registerPicture } = require('./main/picture');
const { registerRecordings } = require('./main/recordings');
const { registerWords } = require('./main/words');
const { registerSubject } = require('./main/subject');
const { registerLightCopies } = require('./main/light-copies');
const { registerPrepared } = require('./main/prepared');
const { registerSpeedCheck } = require('./main/speed-check');
const { registerDriftwave } = require('./main/driftwave');
const { registerProject, noteStartFile, openFromOutside } = require('./main/project');

ipcMain.handle('media:pick', () => pickMedia(getWin()));
registerExport(ipcMain, getWin);
registerExportHelper(ipcMain, getWin);
registerCollect(ipcMain, getWin);
registerPicture(ipcMain, getWin);
registerLookFile(ipcMain, getWin);
registerCaptions(ipcMain, getWin);
registerProject(ipcMain, getWin);
registerRecordings(ipcMain);
registerWords(ipcMain);
registerSubject(ipcMain);
registerLightCopies(ipcMain);
registerPrepared(ipcMain);
registerSpeedCheck(ipcMain);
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
  const firstTime = isFirstTime(app.getPath('userData'));
  ipcMain.handle('app:first-time', () => firstTime);
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
