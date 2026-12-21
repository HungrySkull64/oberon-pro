'use strict';
// Reads a folder dropped on the media bin: the media files in it and in the
// folders inside it.
const fs = require('fs');
const path = require('path');

const MAX_DEPTH = 6;
const MAX_FILES = 2000; // someone dropping a whole drive shouldn't hang the app

// What's directly in a folder, in name order without hidden files, or null if it
// isn't a folder.
async function readEntries(dir) {
  try {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    return entries
      .filter((e) => !e.name.startsWith('.'))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  } catch {
    return null;
  }
}

// { name, files: [paths], folders: [the same again] }, or null if it isn't a
// folder. `isMedia` says which file names to keep; empty folders are left out.
async function listFolder(dir, isMedia, depth = 0, left = { files: MAX_FILES }) {
  const entries = await readEntries(dir);
  if (!entries) return null;
  const out = { name: path.basename(dir) || dir, files: [], folders: [] };
  for (const e of entries) {
    if (left.files <= 0) break;
    const full = path.join(dir, e.name);
    if (e.isFile() && isMedia(e.name)) {
      out.files.push(full);
      left.files--;
    }
    if (e.isDirectory() && depth < MAX_DEPTH) {
      const inner = await listFolder(full, isMedia, depth + 1, left);
      if (inner && (inner.files.length || inner.folders.length)) out.folders.push(inner);
    }
  }
  return out;
}

module.exports = { listFolder };
