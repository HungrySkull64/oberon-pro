'use strict';
// Films of a camera or the screen on disk (no Electron here, so it can be tested on its
// own). While recording, the pictures go to one file as they come and the sound to
// another; at the end FFmpeg puts them in an MP4, without touching the pictures. After a
// crash those two files are still there, and can be finished later.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { inputArgs } = require('./ffmpeg');

const RAW = '.ivf'; // the simplest kind of video file: a size, a time and a picture, over and over

const filmFiles = (dir, name) => ({
  raw: path.join(dir, name + RAW),
  sound: path.join(dir, `${name}.wav`),
  done: path.join(dir, `${name}.mp4`),
});

// "Camera 1", "Camera 2"... in dir, which is made if it isn't there.
function newFilm(dir, kind) {
  fs.mkdirSync(dir, { recursive: true });
  const taken = fs.readdirSync(dir);
  for (let n = 1; ; n++) {
    const name = `${kind} ${n}`;
    if (!taken.some((f) => f.startsWith(`${name}.`))) return filmFiles(dir, name);
  }
}

// Films that were never finished, because the app or the computer stopped.
function unfinishedFilms(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(RAW))
    .map((f) => filmFiles(dir, f.slice(0, -RAW.length)))
    .filter((f) => fs.statSync(f.raw).size > HEADER && !fs.existsSync(f.done));
}

const HEADER = 32;

// Starts the file of the pictures: H.264, each picture `1 / fps` seconds long.
function openPictures(file, { w, h, fps }) {
  const fd = fs.openSync(file, 'wx');
  const head = Buffer.alloc(HEADER);
  head.write('DKIF', 0);
  head.writeUInt16LE(HEADER, 6);
  head.write('H264', 8);
  head.writeUInt16LE(w, 12);
  head.writeUInt16LE(h, 14);
  head.writeUInt32LE(fps, 16);
  head.writeUInt32LE(1, 20);
  fs.writeSync(fd, head);
  let count = 0;
  return {
    write(picture) {
      const size = Buffer.alloc(12);
      size.writeUInt32LE(picture.length, 0);
      size.writeUInt32LE(count, 4);
      fs.writeSync(fd, Buffer.concat([size, picture]));
      count++;
    },
    close: () => fs.closeSync(fd),
  };
}

function finishArgs({ raw, sound }, out) {
  const withSound = fs.existsSync(sound);
  return [
    ...['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'],
    ...inputArgs(raw),
    ...(withSound ? inputArgs(sound) : []),
    ...['-map', '0:v', '-c:v', 'copy'],
    ...(withSound ? ['-map', '1:a', '-c:a', 'aac', '-b:a', '256k'] : []),
    ...['-f', 'mp4', out],
  ];
}

// Makes the MP4 and gives its path. If that fails, what was recorded stays.
async function finishFilm(ffmpeg, files) {
  const part = `${files.done}.part`;
  const code = await new Promise((done, failed) => {
    spawn(ffmpeg, finishArgs(files, part), { stdio: 'ignore', windowsHide: true }).on('error', failed).on('exit', done);
  });
  if (code !== 0) {
    fs.rmSync(part, { force: true });
    throw new Error(`FFmpeg could not finish it. What was recorded is in ${files.raw}`);
  }
  fs.renameSync(part, files.done);
  dropFilm(files);
  return files.done;
}

// Removes the two files it was recorded in.
function dropFilm({ raw, sound }) {
  for (const f of [raw, sound]) fs.rmSync(f, { force: true, maxRetries: 5 });
}

module.exports = { newFilm, openPictures, unfinishedFilms, finishFilm, dropFilm };
