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

// A typed name as Windows allows it: without the characters it refuses, dots or
// spaces at the end, or the names it keeps for devices.
function plainName(name) {
  const plain = name
    .replace(/[<>:"/\\|?*]/g, '-')
    .trim()
    .replace(/[. ]+$/, '');
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(plain) ? `_${plain}` : plain;
}

const ENDINGS = ['mp4', 'mov', 'mp3', 'wav']; // what the app can make

// Where an export goes: the picked folder, or `fallback` if that is gone, and a
// name that no file there has yet. `taken` says the typed name was in use.
function exportPlace({ folder, name, ext }, fallback) {
  if (!ENDINGS.includes(ext)) throw new Error(`WaveCut Pro can't make .${ext} files`);
  const ending = `.${ext}`;
  const typed = name.trim().toLowerCase().endsWith(ending) ? name.trim().slice(0, -ending.length) : name;
  const wanted = `${plainName(typed) || 'My edit'}${ending}`;
  const dir = folder && fs.existsSync(folder) ? folder : fallback;
  const file = freeName(dir, wanted.slice(0, -ending.length), ext);
  return { folder: dir, file: path.basename(file), taken: path.basename(file) !== wanted && wanted };
}

module.exports = { partPath, freeName, plainName, exportPlace };
