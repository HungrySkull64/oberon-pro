'use strict';
// The scripts that mix the edit's sound (src/app/mixer/), in load order, for tests.
const names = ['strips', 'kept-sound', 'voices', 'duck', 'loudness', 'strip-levels', 'desk'];

module.exports = { mixerFiles: names.map((f) => `mixer/${f}.js`) };
