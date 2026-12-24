'use strict';
// Project files on disk (no Electron here, so it can be tested on its own):
// writing them safely, and finding their media again after a move.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isKey } = require('./known-places');

const PROJECT_EXT = 'oberon';
// The second is from when the app was called WaveCut Pro (up to 1.0.1).
const PROJECT_EXTS = [PROJECT_EXT, 'wavecut'];
const MOST_KEYS = 4; // of one media file: the computers it was saved on last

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

// Is `inner` this folder, or anywhere in it?
function isIn(folder, inner) {
  const way = path.relative(folder, inner);
  return !path.isAbsolute(way) && way.split(path.sep)[0] !== '..';
}

// Where a media file is, seen from the project's folder, so that the two can move together.
// Null unless it is in there or in a folder beside it: a longer way would tell in which
// folders someone keeps things, and through their home folder also who they are.
function nearPath(dir, file, home = os.homedir()) {
  const near = path.relative(dir, file);
  if (path.isAbsolute(near)) return null; // on another drive
  const [first, second] = near.split(path.sep);
  if (second === '..') return null;
  const shared = first === '..' ? path.dirname(dir) : dir;
  const throughHome = isIn(shared, home) && (first === '..' || (shared !== home && isIn(home, file)));
  if (throughHome || (first === '..' && shared === path.parse(shared).root)) return null;
  return near.split(path.sep).join('/');
}

const nameIn = (file) => file.split(/[\\/]/).pop();
// What stands for a path in a project. Versions up to 1.2.0 need a full path there: they
// don't find this one, and ask where the file is.
const standIn = (file) => `/${nameIn(file)}`;

// The keys of a list of media in known-places.js. Without them a project is still whole:
// it then asks where its media is.
function keysOf(media, places) {
  const full = media.filter((m) => path.isAbsolute(m.path));
  try {
    const keys = places.keep(full.map((m) => m.path));
    return new Map(full.map((m, i) => [m, keys[i]]));
  } catch {
    return new Map();
  }
}

// Each media file is saved with its name, its keys in `places` (this computer's
// known-places.js), and `near` if it moves along with the project. Keys from other
// computers stay, so a project that goes back and forth works on each of them.
function writeProject(file, data, places) {
  const dir = path.dirname(file);
  const keys = keysOf(data.media, places);
  const media = data.media.map((m) => {
    const near = path.isAbsolute(m.path) ? nearPath(dir, m.path) : null;
    const known = [...new Set([keys.get(m), ...(m.known || [])])].filter(isKey).slice(0, MOST_KEYS);
    return { ...m, path: standIn(m.path), known, ...(near && { near }) };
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

const readProject = (file, places) => locateMedia(parseProject(file), path.dirname(file), places);

// Points each media item to where its file is now, or marks it missing. Only
// full paths count, so nothing in a project can name a web address. Projects saved up to
// 1.2.0 have the full path in them, and so does the safety copy.
function locateMedia(data, dir, places) {
  if (!Array.isArray(data?.media)) return data;
  const isThere = (p) => path.isAbsolute(p) && fs.existsSync(p);
  const media = data.media.map((item) => {
    if (typeof item?.path !== 'string') return item;
    const { near, ...m } = item;
    const full = Array.isArray(m.known) && m.path === standIn(m.path) ? null : m.path;
    const known = (Array.isArray(m.known) ? m.known : []).map(places.find);
    const moved = typeof near === 'string' && dir ? path.resolve(dir, near) : null;
    const paths = [full, ...known, moved].filter(Boolean);
    const there = paths.find(isThere);
    return { ...m, path: there || paths[0] || nameIn(m.path), missing: !there };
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
  nearPath,
  writeProject,
  parseProject,
  readProject,
  locateMedia,
  namesIn,
  projectIn,
};
