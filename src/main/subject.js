'use strict';
// Finding and following subjects for the window. The work is done by
// subject/process.js, which runs only while a subject is being picked.
const { utilityProcess } = require('electron');
const path = require('path');
const { ffmpegPath } = require('./ffmpeg');

let child = null;
let nextId = 1;
const waiting = new Map(); // job id -> { done, failed, progress }

function start() {
  child = utilityProcess.fork(path.join(__dirname, 'subject', 'process.js'), [], { serviceName: 'Subject' });
  const mine = child;
  child.on('message', (m) => {
    const job = waiting.get(m.id);
    if (!job) return;
    if (!m.done && !m.error) {
      job.progress(m);
      return;
    }
    waiting.delete(m.id);
    if (m.error) job.failed(new Error(m.error));
    else job.done(m.answer);
  });
  child.on('exit', () => {
    if (child === mine) end(new Error('Finding the subject stopped by itself'));
  });
}

function end(why) {
  child = null;
  for (const job of waiting.values()) job.failed(why);
  waiting.clear();
}

function close() {
  const old = child;
  end(new Error('Stopped'));
  old?.kill();
}

function ask(what, details, progress = () => {}) {
  if (!child) start();
  return new Promise((done, failed) => {
    const id = nextId++;
    waiting.set(id, { done, failed, progress });
    child.postMessage({ id, do: what, ...details });
  });
}

function registerSubject(ipcMain) {
  ipcMain.handle('subject:open', (e, video) => ask('open', { video, ffmpeg: ffmpegPath() }));
  ipcMain.handle('subject:pick', (e, frame, things) => ask('pick', { frame, things }));
  ipcMain.handle('subject:follow', (e, way) =>
    ask('follow', way, ({ frames, seen, on, last }) => {
      if (!e.sender.isDestroyed()) e.sender.send('subject:followed', { frames, seen, on, last });
    }),
  );
  // `what`: { video, first, end } and maybe { frame, things }. Gives false if it was stopped.
  ipcMain.handle('subject:watch', (e, what) =>
    ask('watch', { ...what, ffmpeg: ffmpegPath() }, ({ looks }) => {
      if (!e.sender.isDestroyed()) e.sender.send('subject:watched', looks);
    }),
  );
  ipcMain.on('subject:stop', () => child?.postMessage({ stop: true }));
  ipcMain.on('subject:close', close);
}

module.exports = { registerSubject };
