'use strict';
// What the editor window may never do, whatever ends up in it: go to another page,
// open a window, use the internet, or use more of the computer than it needs.
const { filmScreens } = require('./recordings');

const ONLINE = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] };
// The microphone and the cameras, a screen picked in the recording bar (recordings.js), the
// names of the computer’s fonts and speakers, and the full screen.
const ALLOWED = ['media', 'display-capture', 'local-fonts', 'fullscreen', 'speaker-selection'];

const mayUse = (permission) => ALLOWED.includes(permission);

function guardWindow({ webContents }) {
  webContents.on('will-navigate', (e) => e.preventDefault());
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const { session } = webContents;
  session.webRequest.onBeforeRequest(ONLINE, (details, answer) => answer({ cancel: true }));
  session.setPermissionRequestHandler((_, permission, answer) => answer(mayUse(permission)));
  session.setPermissionCheckHandler((_, permission) => mayUse(permission));
  filmScreens(session);
}

module.exports = { guardWindow };
