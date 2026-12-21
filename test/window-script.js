'use strict';
// Loads one or more of the window's plain-data scripts (src/app/**/*.js) for testing and
// returns the names asked for. Results are copied so they compare as normal data.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load(file, names) {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', f), 'utf8');
  const code = [file].flat().map(read).join('\n');
  return vm.runInNewContext(`${code}\n;({ ${names.join(', ')} })`, {});
}
const plain = (v) => JSON.parse(JSON.stringify(v));

module.exports = { load, plain };
