'use strict';
// The folder of light copies (light-copies.js): what each is called, how far an
// unfinished one is, and which to delete when they take too much room.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const GB = 1024 ** 3;
const MOST_BYTES = 50 * GB; // for all copies together
const LEAVE_FREE = 10 * GB; // on the disk

// Another name when the original changes, so an old copy is never used for it. `deep`: the
// copy keeps 10 bits a color, which the first ones didn't.
function copyName(file, { size, mtimeMs }, deep = false) {
  return crypto
    .createHash('sha256')
    .update(`${deep ? 2 : 1}|${file}|${size}|${mtimeMs}`)
    .digest('hex')
    .slice(0, 24);
}

// The files that belong to one copy: the finished one, the pictures so far, and
// a note of how many of those are whole.
function copyFiles(folder, name) {
  const base = path.join(folder, name);
  return { done: `${base}.mp4`, pictures: `${base}.h264`, note: `${base}.json`, part: `${base}.part` };
}

// Everything in the folder: { name, bytes, used }, `used` being when it last was.
function listCopies(folder) {
  const copies = new Map();
  for (const file of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
    const stat = fs.statSync(path.join(folder, file), { throwIfNoEntry: false });
    if (!stat) continue;
    const name = file.split('.')[0];
    const copy = copies.get(name) || { name, bytes: 0, used: 0 };
    copies.set(name, { name, bytes: copy.bytes + stat.size, used: Math.max(copy.used, stat.mtimeMs) });
  }
  return [...copies.values()];
}

// Names to delete so that `most` bytes are left at the most: the longest unused
// first, never one in `keep`.
function tooMany(copies, most, keep) {
  let bytes = copies.reduce((n, c) => n + c.bytes, 0);
  const drop = [];
  for (const c of copies.filter((x) => !keep.has(x.name)).sort((a, b) => a.used - b.used)) {
    if (bytes <= most) break;
    bytes -= c.bytes;
    drop.push(c.name);
  }
  return drop;
}

function removeCopy(folder, name) {
  // One that is still open, on Windows, stays for the next time.
  for (const file of Object.values(copyFiles(folder, name))) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      /* next time */
    }
  }
}

// Makes room for more. False when there is none: the disk is nearly full.
function makeRoom(folder, keep, most = MOST_BYTES) {
  const drop = tooMany(listCopies(folder), most, keep);
  for (const name of drop) removeCopy(folder, name);
  const total = listCopies(folder).reduce((n, c) => n + c.bytes, 0);
  const { bavail, bsize } = fs.statfsSync(folder);
  return total <= most && bavail * bsize > LEAVE_FREE;
}

module.exports = { copyName, copyFiles, listCopies, tooMany, removeCopy, makeRoom };
