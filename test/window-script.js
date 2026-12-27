'use strict';
// Loads the window's plain-data scripts (src/app/) for testing, in the order given,
// and returns the names asked for. `around` stands in for what they use from the
// rest of the window. The engine's sums are the real ones.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { engine } = require('../src/main/engine');
const { ffmpegPath } = require('../src/main/ffmpeg');
const { packedEngine } = require('../src/main/packed-engine');
const { soundEngine } = require('../src/main/sound-engine');

function load(files, names, around = {}) {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', file), 'utf8');
  around.ob ||= { ...engine, ...soundEngine(engine, ffmpegPath()), ...packedEngine(engine) }; // as the preload hands them on
  const code = [files].flat().map(read).join('\n');
  return vm.runInNewContext(`${code}\n;({ ${names.join(', ')} })`, around);
}

// A plain copy, so results compare as normal data.
const plain = (v) => JSON.parse(JSON.stringify(v));

module.exports = { load, plain };
