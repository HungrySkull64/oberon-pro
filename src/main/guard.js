'use strict';
// What the editor window may never do, whatever ends up in it: go to another page,
// open a window, use the internet, or use more of the computer than it needs.
const ONLINE = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] };
// The microphone, the names of the computer's fonts and speakers, and the full screen.
const ALLOWED = ['media', 'local-fonts', 'fullscreen', 'speaker-selection'];

const mayUse = (permission, kinds = []) => ALLOWED.includes(permission) && !kinds.includes('video');

function guardWindow({ webContents }) {
  webContents.on('will-navigate', (e) => e.preventDefault());
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const { session } = webContents;
  session.webRequest.onBeforeRequest(ONLINE, (details, answer) => answer({ cancel: true }));
  session.setPermissionRequestHandler((_, permission, answer, { mediaTypes }) =>
    answer(mayUse(permission, mediaTypes)),
  );
  session.setPermissionCheckHandler((_, permission, origin, { mediaType }) => mayUse(permission, [mediaType]));
}

module.exports = { guardWindow };
