'use strict';
// Loads the Rust engine (engine/wavecut_engine.node). In a packaged app it sits in
// the resources folder; in development it is built by `npm run engine`.
const path = require('path');

function enginePath() {
  const packaged =
    process.resourcesPath &&
    !process.defaultApp &&
    require('fs').existsSync(path.join(process.resourcesPath, 'wavecut_engine.node'));
  return packaged
    ? path.join(process.resourcesPath, 'wavecut_engine.node')
    : path.join(__dirname, '..', '..', 'engine', 'wavecut_engine.node');
}

let engine = null;
let loadError = null;
try {
  engine = require(enginePath());
} catch (err) {
  loadError = err;
}

module.exports = { engine, loadError, enginePath };
