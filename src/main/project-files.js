'use strict';
// Project files on disk (no Electron here, so it can be tested on its own):
// writing them safely, and finding their media again after a move.
const fs = require('fs');
const path = require('path');

const PROJECT_EXT = 'oberon';
// The second is from when the app was called WaveCut Pro (up to 1.0.1).
const PROJECT_EXTS = [PROJECT_EXT, 'wavecut'];

const isProject = (file) => PROJECT_EXTS.some((ext) => file.toLowerCase().endsWith(`.${ext}`));
const projectName = (file) => (isProject(file) ? path.parse(file).name : path.basename(file));

// Writes beside the old file first and then takes its place, so a crash or a
// full disk halfway never costs the last good save.
function writeSafely(file, text) {
  const part = `${file}.saving`;
  try {
    const fd = fs.openSync(part, 'w');
    try {
      fs.writeFileSync(fd, text);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(part, file);
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw e;
  }
}

// Each media file is saved with its full path and with its path seen from the
// project (`near`), so a project folder can move with its media in it.
function writeProject(file, data) {
  const dir = path.dirname(file);
  const media = data.media.map((m) => {
    const near = path.relative(dir, m.path);
    return path.isAbsolute(near) ? m : { ...m, near: near.split(path.sep).join('/') }; // absolute: on another drive
  });
  writeSafely(file, `${JSON.stringify({ ...data, media }, null, 1)}\n`);
}

// What a project file says, as it is.
function parseProject(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error(`${path.basename(file)} is no longer there. Was it moved or renamed?`);
    if (e instanceof SyntaxError) throw new Error(`${path.basename(file)} is damaged or isn't a project.`);
    throw e;
  }
}

const readProject = (file) => locateMedia(parseProject(file), path.dirname(file));

// Points each media item to where its file is now, or marks it missing. Only
// full paths count, so nothing in a project can name a web address.
function locateMedia(data, dir) {
  if (!Array.isArray(data?.media)) return data;
  const isThere = (p) => path.isAbsolute(p) && fs.existsSync(p);
  const media = data.media.map((item) => {
    if (typeof item?.path !== 'string') return item;
    const { near, ...m } = item;
    if (isThere(m.path)) return { ...m, missing: false };
    const moved = typeof near === 'string' && dir ? path.resolve(dir, near) : null;
    return moved && isThere(moved) ? { ...m, path: moved, missing: false } : { ...m, missing: true };
  });
  return { ...data, media };
}

// Which of these file names are in a folder: { name: full path }.
function namesIn(dir, names) {
  const files = names.map((n) => [n, path.join(dir, path.basename(n))]);
  return Object.fromEntries(files.filter(([, file]) => fs.existsSync(file)));
}

// The project among a command line's words, for "Open with" and files dropped on the app.
function projectIn(words, cwd) {
  const word = words.find(isProject);
  return word ? path.resolve(cwd, word) : null;
}

module.exports = {
  PROJECT_EXT,
  PROJECT_EXTS,
  isProject,
  projectName,
  writeSafely,
  writeProject,
  parseProject,
  readProject,
  locateMedia,
  namesIn,
  projectIn,
};
