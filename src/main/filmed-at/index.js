'use strict';
// Takes where it was filmed out of a video or photo, for copies that are given to
// someone else (no Electron here, so it can be tested on its own). Phones and cameras
// write that in the file. It is wiped in place, so nothing moves in the file: every
// picture and sound stays exactly as it was. Never use it on someone's own file.
const fs = require('fs');
const { isMovie, wipeMovie } = require('./movie');
const { isPicture, wipePicture } = require('./picture');

const MOST = 256 * 1024 * 1024; // bytes of a photo

// What the wipers read and write: a file, or a part of one.
const fileParts = (fd, size) => ({
  size,
  read(at, bytes) {
    const b = Buffer.alloc(Math.max(0, Math.min(bytes, size - at)));
    let done = 0;
    while (done < b.length) {
      const got = fs.readSync(fd, b, done, b.length - done, at + done);
      if (!got) throw new Error('The file is shorter than it says');
      done += got;
    }
    return b;
  },
  write: (at, b) => fs.writeSync(fd, b, 0, b.length, at),
});

// False if this kind of file may have a place in it that can't be taken out.
function wipePlace(file) {
  const fd = fs.openSync(file, 'r+');
  try {
    const parts = fileParts(fd, fs.fstatSync(fd).size);
    const head = parts.read(0, 16);
    if (isMovie(head)) wipeMovie(parts);
    else if (isPicture(head)) {
      if (parts.size > MOST) return false;
      const all = parts.read(0, parts.size);
      if (wipePicture(all)) parts.write(0, all);
    } else return !/\.(mts|m2ts)$/i.test(file); // camcorders put it between the pictures
    return true;
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { wipePlace };
