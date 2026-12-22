'use strict';
// Voice recordings on disk (no Electron here, so it can be tested on its own):
// WAV files written as the sound comes in, so a crash loses next to nothing.
const fs = require('fs');
const path = require('path');

const HEADER = 44;
const BYTES = 3; // a sample: 24 bits

// "Voice 1.wav", "Voice 2.wav"... in dir, which is made if it isn't there.
function newVoiceFile(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (let n = 1; ; n++) {
    const file = path.join(dir, `Voice ${n}.wav`);
    if (!fs.existsSync(file)) return file;
  }
}

function wavHeader(rate, bytes) {
  const h = Buffer.alloc(HEADER);
  h.write('RIFF', 0);
  h.writeUInt32LE(HEADER - 8 + bytes, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // plain samples
  h.writeUInt16LE(1, 22); // one channel
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * BYTES, 28);
  h.writeUInt16LE(BYTES, 32);
  h.writeUInt16LE(8 * BYTES, 34);
  h.write('data', 36);
  h.writeUInt32LE(bytes, 40);
  return h;
}

// Starts a file. write() takes samples from -1 to 1.
function openVoiceFile(file, rate) {
  const fd = fs.openSync(file, 'wx');
  let bytes = 0;
  fs.writeSync(fd, wavHeader(rate, 0));
  return {
    write(samples) {
      const b = Buffer.alloc(samples.length * BYTES);
      samples.forEach((x, i) => b.writeIntLE(Math.round(Math.max(-1, Math.min(1, x)) * 0x7fffff), i * BYTES, BYTES));
      fs.writeSync(fd, b, 0, b.length, HEADER + bytes);
      bytes += b.length;
      // The header always tells how much there is so far.
      fs.writeSync(fd, wavHeader(rate, bytes), 0, HEADER, 0);
    },
    close: () => fs.closeSync(fd),
    // Closes it and throws it away.
    discard() {
      fs.closeSync(fd);
      fs.rmSync(file, { force: true });
    },
  };
}

module.exports = { newVoiceFile, openVoiceFile };
