'use strict';
// Copies a project and all its media into one new folder (no Electron here, so
// it can be tested on its own): <name>/<name>.oberon and <name>/Media/...
// The project file goes in last, so a folder without one is an unfinished copy.
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');
const { Transform } = require('stream');
const { engine } = require('./engine');
const { kindOf } = require('./media-kinds');
const { PROJECT_EXT, writeProject } = require('./project-files');

const MEDIA_FOLDER = 'Media';
const CHUNK = 4 * 1024 * 1024; // big reads, so large videos copy quickly

// "clip.mp4", or "clip 2.mp4", "clip 3.mp4"... Case is ignored, as on Windows.
function unusedName(taken, file) {
  const { name, ext } = path.parse(file);
  let free = name + ext;
  for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${name} ${n}${ext}`;
  taken.add(free.toLowerCase());
  return free;
}

const sizeOf = (file) => {
  try {
    const s = fs.statSync(file);
    return s.isFile() ? s.size : null;
  } catch {
    return null; // moved, renamed or deleted
  }
};

// What there is to copy: { files: [{ from, name, bytes }], bytes, missing: [names] }.
// A file that is in Media twice is copied once. Only media is ever copied: a project from
// someone else could name a private file, to be sent back to them with the copy.
function planCollect(media) {
  const taken = new Set();
  const plan = { files: [], bytes: 0, missing: [] };
  const seen = new Set();
  for (const { path: from } of media) {
    if (seen.has(from)) continue;
    seen.add(from);
    const bytes = path.isAbsolute(from) && kindOf(from) ? sizeOf(from) : null;
    if (bytes === null) plan.missing.push(path.basename(from));
    else {
      plan.files.push({ from, name: unusedName(taken, path.basename(from)), bytes });
      plan.bytes += bytes;
    }
  }
  return plan;
}

// A new folder called `name` in `dir`, or "name 2", "name 3"... Never one that exists.
function makeFolder(dir, name) {
  for (let n = 1; ; n++) {
    const folder = path.join(dir, n > 1 ? `${name} ${n}` : name);
    try {
      fs.mkdirSync(folder);
      return folder;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
}

// Gives whether the copy no longer says where it was filmed.
async function copyFile(from, to, signal, copied) {
  const count = new Transform({
    highWaterMark: CHUNK,
    transform(chunk, _, next) {
      copied(chunk.length);
      next(null, chunk);
    },
  });
  await pipeline(
    fs.createReadStream(from, { highWaterMark: CHUNK }),
    count,
    fs.createWriteStream(to, { flags: 'wx' }),
    {
      signal,
    },
  );
  const wiped = await placeWiped(to);
  const { atime, mtime } = fs.statSync(from);
  fs.utimesSync(to, atime, mtime);
  return wiped;
}

// Takes where it was filmed out of a copy (engine/core/src/filmed_at/). False if that can't
// be done.
async function placeWiped(copy) {
  try {
    return await engine.wipePlace(copy);
  } catch {
    return false; // a damaged file, most likely: it is copied as it is
  }
}

function checkRoom(dir, bytes) {
  const { bavail, bsize } = fs.statfsSync(dir);
  const free = bavail * bsize;
  const gb = (n) => `${(n / 1e9).toFixed(1)} GB`;
  if (bytes > free) throw new Error(`There isn't enough room there: it needs ${gb(bytes)} and ${gb(free)} is free.`);
}

// Makes the copy in `dir` and gives back { folder, file, bytes, missing, unsure }: `unsure`
// are the names of copies that may still say where they were filmed. If it is stopped
// (`signal`) or fails, the new folder goes again; nothing else is touched.
async function collectInto(dir, name, data, { signal, places, progress = () => {} } = {}) {
  const plan = planCollect(data.media);
  checkRoom(dir, plan.bytes);
  const folder = makeFolder(dir, name);
  try {
    const into = path.join(folder, MEDIA_FOLDER);
    if (plan.files.length) fs.mkdirSync(into);
    let done = 0;
    const unsure = [];
    const copies = new Map();
    for (const f of plan.files) {
      const to = path.join(into, f.name);
      const wiped = await copyFile(f.from, to, signal, (n) => {
        done += n;
        progress(plan.bytes ? Math.min(1, done / plan.bytes) : 1, f.name);
      });
      if (!wiped) unsure.push(f.name);
      copies.set(f.from, to);
    }
    const media = data.media.map((m) => {
      const to = copies.get(m.path);
      return to ? { ...m, path: to, name: path.basename(to), known: [] } : m;
    });
    const file = path.join(folder, `${name}.${PROJECT_EXT}`);
    writeProject(file, { ...data, media }, places);
    return { folder, file, bytes: plan.bytes, missing: plan.missing, unsure };
  } catch (e) {
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
    throw e;
  }
}

module.exports = { planCollect, collectInto };
