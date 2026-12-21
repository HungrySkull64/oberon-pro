'use strict';
// Reads a folder dropped on the media bin: the media files in it and in the
// folders inside it.
const fs = require('fs');
const path = require('path');

const MAX_DEPTH = 6;
const MAX_FILES = 2000; // someone dropping a whole drive shouldn't hang the app

// { name, files: [paths], folders: [the same again] }, or null if it isn't a
// folder. `isMedia` says which file names to keep; empty folders are left out.
async function listFolder(dir, isMedia, depth = 0, left = { files: MAX_FILES }) {
  let entries;
  try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return null; }
  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const out = { name: path.basename(dir) || dir, files: [], folders: [] };
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isFile() && isMedia(e.name) && left.files > 0) { out.files.push(full); left.files--; }
    if (e.isDirectory() && depth < MAX_DEPTH && left.files > 0) {
      const sub = await listFolder(full, isMedia, depth + 1, left);
      if (sub && (sub.files.length || sub.folders.length)) out.folders.push(sub);
    }
  }
  return out;
}

module.exports = { listFolder };
