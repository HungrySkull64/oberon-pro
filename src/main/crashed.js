'use strict';
// When the editor window's process stops (out of memory, or a graphics driver that fails):
// says so, and opens the window again with the work that was in it.
const { dialog } = require('electron');
const { dropExport } = require('./export');
const { bringBackWork } = require('./project');

const SOON = 60000; // ms: stopping again this fast, the work itself may be what does it

function guardCrash(win) {
  let last = -Infinity;
  win.webContents.on('render-process-gone', async (e, { reason }) => {
    if (reason === 'clean-exit' || win.isDestroyed()) return;
    dropExport(win.webContents, win);
    const now = Date.now();
    const again = now - last < SOON;
    last = now;
    const { response } = await dialog.showMessageBox(win, {
      type: 'error',
      buttons: ['Open again', 'Close'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
      message: 'Oberon Pro stopped unexpectedly.',
      detail: 'Your work is safe, except perhaps for the last ten seconds.',
    });
    if (win.isDestroyed()) return;
    if (response !== 0) {
      win.destroy(); // the safety copy is offered next time
      return;
    }
    bringBackWork(!again);
    win.webContents.reload();
  });
}

module.exports = { guardCrash };
