'use strict';
// Files on other computers (no Electron here, so it can be tested on its own).
// Windows signs in to another computer by itself as soon as a file there is looked
// for, which tells it who you are. A project from someone else could name any
// computer, so the ones it names are found here before anything looks for them.
const path = require('path');

// The other computer a path leads to, in small letters; the path itself if it is of
// a kind no project saves; or null if it is on this one. Only Windows has these.
function computerIn(file, platform = process.platform) {
  if (platform !== 'win32') return null;
  if (/^[a-z]:[\\/]/i.test(file) || /^[\\/](?![\\/]|\?\?)/.test(file)) return null;
  const share = /^[\\/]{2}([^\\/?.][^\\/]*)/.exec(file);
  return share ? share[1].toLowerCase() : file;
}

// The other computers a project's media is on, apart from the one it is on itself.
function computersIn(data, projectFile, platform = process.platform) {
  if (platform !== 'win32' || !Array.isArray(data?.media)) return [];
  const dir = path.win32.dirname(projectFile);
  const paths = data.media.flatMap((m) => [
    m?.path,
    typeof m?.near === 'string' ? path.win32.resolve(dir, m.near) : null,
  ]);
  const own = computerIn(projectFile, platform);
  const found = paths.filter((p) => typeof p === 'string').map((p) => computerIn(p, platform));
  return [...new Set(found)].filter((c) => c && c !== own);
}

module.exports = { computerIn, computersIn };
