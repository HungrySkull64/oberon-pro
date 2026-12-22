'use strict';
// The window's way to the Driftwave player: turning the link on and off, playing
// a file there, and asking what is playing. The link itself is in driftwave-link.js.
const { app } = require('electron');
const os = require('os');
const { createDriftwaveLink, linkAddress, readPlayerState } = require('./driftwave-link');

function userName() {
  try {
    return os.userInfo().username;
  } catch {
    return ''; // some accounts have no name to look up
  }
}

function registerDriftwave(ipcMain, getWin) {
  const link = createDriftwaveLink({
    address: linkAddress(process.platform, userName(), app.getPath('appData')),
    tell: (status) => {
      const win = getWin();
      if (win && !win.isDestroyed()) win.webContents.send('driftwave:status', status);
    },
  });
  ipcMain.handle('driftwave:turn', (e, on) => link.turn(!!on));
  ipcMain.handle('driftwave:play', async (e, file, at) => {
    await link.ask('open', { path: String(file), at: Number(at) || 0 });
  });
  // What is playing and where. Driftwave stops there, as WaveCut Pro takes over.
  ipcMain.handle('driftwave:take', async () => {
    const state = readPlayerState(await link.ask('state'));
    if (state.path) await link.ask('pause');
    return state;
  });
  app.on('will-quit', () => link.turn(false));
}

module.exports = { registerDriftwave };
