'use strict';
// The app's side of the speed check (src/app/speed-check/): the made-up videos it is timed
// with, in a folder that goes away afterwards, and what this computer is. Nothing is sent
// anywhere: the person copies the results themselves.
const { app, clipboard } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ffmpegPath } = require('./ffmpeg');

// Moving shapes with some grain, and a keyframe a second, much like a phone's video.
const VIDEOS = {
  hd: { madeUp: 'testsrc2=s=1920x1080:r=30:d=4,noise=alls=10:allf=t', rate: 30, bits: '16M' },
  uhd: { madeUp: 'testsrc2=s=3840x2160:r=60:d=2,noise=alls=10:allf=t', rate: 60, bits: '50M' },
};

let current = null; // { child, stopped }

const checkFolder = () => path.join(app.getPath('userData'), 'Speed check');

const videoArgs = ({ madeUp, rate, bits }, file) => [
  ...['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-f', 'lavfi'],
  ...['-i', madeUp],
  ...['-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'superfast', '-b:v', bits, '-g', String(rate), file],
];

function makeVideo(mine, video, file) {
  return new Promise((ok, failed) => {
    if (mine.stopped) {
      ok();
      return;
    }
    mine.child = spawn(ffmpegPath(), videoArgs(video, file), { stdio: 'ignore', windowsHide: true });
    mine.child.on('error', failed);
    mine.child.on('exit', (code) => {
      if (code === 0 || mine.stopped) ok();
      else failed(new Error("The test videos couldn't be made. Is the disk full?"));
    });
  });
}

const aboutComputer = () => ({
  system: `${os.type()} ${os.release()}`,
  processor: os.cpus()[0]?.model.trim() || 'unknown',
  threads: os.cpus().length,
  memory: Math.round(os.totalmem() / 1024 ** 3),
});

// Gives { videos: { hd, uhd }, part, sound, computer }, or null when it was stopped. `part` is
// the file for the export that is timed, and `sound` where its sound would go.
async function beginCheck() {
  endCheck();
  const mine = { child: null, stopped: false };
  current = mine;
  removeFiles(); // of one that a crash cut short
  fs.mkdirSync(checkFolder(), { recursive: true });
  const inFolder = (name) => path.join(checkFolder(), name);
  const videos = {};
  for (const [name, video] of Object.entries(VIDEOS)) {
    videos[name] = inFolder(`${name}.mp4`);
    await makeVideo(mine, video, videos[name]);
  }
  if (mine.stopped) return null;
  return { videos, part: inFolder('export.mp4'), sound: inFolder('sound.f32'), computer: aboutComputer() };
}

function endCheck() {
  if (!current) return;
  current.stopped = true;
  current.child?.kill('SIGKILL');
  current = null;
  removeFiles();
}

function removeFiles() {
  try {
    fs.rmSync(checkFolder(), { recursive: true, force: true, maxRetries: 5 });
  } catch {
    // Still open in Windows: the next check removes them.
  }
}

function registerSpeedCheck(ipcMain) {
  ipcMain.handle('speed-check:begin', beginCheck);
  ipcMain.handle('speed-check:end', endCheck);
  ipcMain.handle('speed-check:copy', (e, text) => clipboard.writeText(String(text)));
  app.on('will-quit', endCheck);
}

module.exports = { registerSpeedCheck };
