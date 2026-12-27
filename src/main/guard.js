'use strict';
// What the editor window may never do, whatever ends up in it: go to another page,
// open a window, use the internet, or use more of the computer than it needs.
const { pathToFileURL } = require('url');
const { filmScreens } = require('./recordings');

const ONLINE = ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'];
const FILES = 'file://*/*';

// Is this the address of a file on another computer? Windows signs in to that computer by
// itself (network-places.js), so the window never loads one; the app may be on one itself.
function isElsewhere(address, own = pathToFileURL(__dirname).host) {
  const { protocol, host, pathname } = new URL(address);
  if (protocol !== 'file:') return false;
  return host ? host !== own : /^(\/|\\|%5c|%2f){2}/i.test(pathname);
}

// The microphone and the cameras, a screen picked in the recording bar (recordings.js), the
// names of the computer’s fonts and speakers, and the full screen.
const ALLOWED = ['media', 'display-capture', 'local-fonts', 'fullscreen', 'speaker-selection'];

const mayUse = (permission) => ALLOWED.includes(permission);

function guardWindow({ webContents }) {
  webContents.on('will-navigate', (e) => e.preventDefault());
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const { session } = webContents;
  session.webRequest.onBeforeRequest({ urls: [...ONLINE, FILES] }, ({ url }, answer) =>
    answer({ cancel: !url.startsWith('file:') || isElsewhere(url) }),
  );
  session.setPermissionRequestHandler((_, permission, answer) => answer(mayUse(permission)));
  session.setPermissionCheckHandler((_, permission) => mayUse(permission));
  filmScreens(session);
}

module.exports = { guardWindow, isElsewhere };
