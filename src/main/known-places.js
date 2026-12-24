'use strict';
// Where the media of projects is on this computer (no Electron here, so it can be tested
// on its own). A project may be given to someone else, so it doesn't say in which folders
// its media is: it has a key for every file, and only this list, which stays on this
// computer, tells which file that is.
const crypto = require('crypto');
const fs = require('fs');

const MOST = 20000; // files; the ones saved longest ago go first
const isKey = (key) => typeof key === 'string' && /^[0-9a-f]{24}$/.test(key);

function readPlaces(file) {
  try {
    const { secret, places } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof secret === 'string' && secret && Array.isArray(places)) return { secret, places: new Map(places) };
  } catch {
    // None yet.
  }
  return { secret: crypto.randomBytes(32).toString('hex'), places: new Map() };
}

// The list in `file`; `write` puts a text there.
function openPlaces(file, write) {
  const { secret, places } = readPlaces(file);
  let kept = true; // on disk
  // Without the secret, trying likely paths can't tell what a key stands for.
  const keyOf = (path) => crypto.createHmac('sha256', secret).update(path).digest('hex').slice(0, 24);
  return {
    // The path a key stands for, or null if it isn't from this computer.
    find: (key) => (isKey(key) && typeof places.get(key) === 'string' ? places.get(key) : null),
    // Gives the keys of these paths, and remembers them.
    keep(paths) {
      const keys = paths.map(keyOf);
      if (keys.some((key) => !places.has(key))) kept = false;
      keys.forEach((key, i) => {
        places.delete(key);
        places.set(key, paths[i]); // at the end, as the newest
      });
      if (!kept) write(file, JSON.stringify({ secret, places: [...places].slice(-MOST) }));
      kept = true;
      return keys;
    },
  };
}

module.exports = { openPlaces, isKey };
