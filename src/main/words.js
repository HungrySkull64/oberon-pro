'use strict';
// Reads the words said in a file, with the speech model that ships with the app.
// The work is done by words-process.js.
const { utilityProcess } = require('electron');
const fs = require('fs');
const path = require('path');
const { ffmpegPath } = require('./ffmpeg');

let running = null; // one file at a time

// In a packaged app the model is in the resources folder; in development
// `npm run speech` puts it in build/speech.
function modelFolder() {
  const folders = [
    process.resourcesPath && path.join(process.resourcesPath, 'speech'),
    path.join(__dirname, '..', '..', 'build', 'speech'),
  ];
  return folders.find((f) => f && fs.existsSync(path.join(f, 'model.int8.onnx'))) || null;
}

function stopWords() {
  if (running) running.kill();
  running = null;
}

// Settles with the words, or null when stopped. progress(seconds) says how far it is.
function readWords(file, progress) {
  stopWords();
  const model = modelFolder();
  if (!model) return Promise.reject(new Error('The speech model is missing (run "npm run speech")'));
  return new Promise((done, failed) => {
    const child = utilityProcess.fork(path.join(__dirname, 'words-process.js'), [], { serviceName: 'Speech' });
    running = child;
    const end = (settle, value) => {
      if (running === child) running = null;
      child.kill();
      settle(value);
    };
    child.on('message', (m) => {
      if (m.words) end(done, m.words);
      else if (m.error) end(failed, new Error(m.error));
      else progress(m.progress);
    });
    child.on('exit', () => {
      if (running === child) end(failed, new Error('Speech recognition stopped by itself'));
      else done(null);
    });
    child.postMessage({ file, model, ffmpeg: ffmpegPath(), library: require.resolve('sherpa-onnx-node') });
  });
}

function registerWords(ipcMain) {
  ipcMain.handle('words:read', (e, file) =>
    readWords(file, (seconds) => {
      if (!e.sender.isDestroyed()) e.sender.send('words:progress', seconds);
    }),
  );
  ipcMain.on('words:stop', stopWords);
}

module.exports = { registerWords };
