'use strict';
// Names for exported files (no Electron here, so it can be tested on its own).
const fs = require('fs');
const path = require('path');

// The unfinished file sits beside the real one and only takes its name once
// complete, so a stopped export never leaves a broken video or harms an old one.
function partPath(file) {
  const { dir, name, ext } = path.parse(file);
  return path.join(dir, `${name}.exporting${ext}`);
}

// dir/name.ext, or "name 2", "name 3"... if that's taken.
function freeName(dir, name, ext) {
  for (let n = 1; ; n++) {
    const file = path.join(dir, `${name}${n > 1 ? ` ${n}` : ''}.${ext}`);
    if (!fs.existsSync(file)) return file;
  }
}

function samePath(a, b) {
  const norm = (p) => (process.platform === 'linux' ? path.resolve(p) : path.resolve(p).toLowerCase());
  return norm(a) === norm(b);
}

module.exports = { partPath, freeName, samePath };
