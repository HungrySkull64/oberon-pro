'use strict';
// The scripts that mix the edit's sound (src/app/mixer/), in load order, for tests.
const names = ['strips', 'loudness', 'strip-levels', 'clip-pages', 'plan', 'desk'];

module.exports = { mixerFiles: names.map((f) => `mixer/${f}.js`) };
