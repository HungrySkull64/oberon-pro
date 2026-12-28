'use strict';
// Opens the real app with a few small made-up clips, and gives tests plain ways
// to use it (press a key, drag from here to there) and to read what it holds.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');
const { ffmpegPath } = require('../../src/main/ffmpeg');

const ROOT = path.join(__dirname, '..', '..');

// Two videos with sound, a song and a picture.
function makeMedia(dir) {
  const ffmpeg = (...args) => execFileSync(ffmpegPath(), ['-v', 'error', '-y', ...args]);
  const files = ['one.mp4', 'two.mp4', 'song.wav', 'photo.png'].map((f) => path.join(dir, f));
  const video = (picture, hz, seconds, file) => {
    ffmpeg(
      '-f',
      'lavfi',
      '-i',
      `${picture}=s=640x360:r=30:d=${seconds}`,
      '-f',
      'lavfi',
      '-i',
      `sine=${hz}:d=${seconds}`,
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      file,
    );
  };
  video('testsrc2', 440, 4, files[0]);
  video('smptebars', 660, 3, files[1]);
  ffmpeg('-f', 'lavfi', '-i', 'sine=220:d=6:r=48000', files[2]);
  ffmpeg('-f', 'lavfi', '-i', 'mandelbrot=s=320x240', '-frames:v', '1', files[3]);
  return files;
}

// Runs in the window: keeps every microphone, camera and screen that is ever turned on.
function noteStreams() {
  window.streams = [];
  const devices = navigator.mediaDevices;
  for (const ask of ['getUserMedia', 'getDisplayMedia']) {
    const real = devices[ask].bind(devices);
    devices[ask] = async (what) => {
      const stream = await real(what);
      window.streams.push(stream);
      return stream;
    };
  }
}

// The app's helper processes can still be writing for a moment after it is gone.
async function removeFolder(dir, tries = 15) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    if (tries <= 1) throw e;
    await new Promise((r) => {
      setTimeout(r, 200);
    });
    await removeFolder(dir, tries - 1);
  }
}

// From the start page to an empty project, if the app opened on it. Versions up to 1.1.0
// have none.
async function passStartPage(page) {
  await page.waitForFunction(() => {
    const start = document.getElementById('start');
    return !start || start.hidden || start.dataset.stage === 'open';
  });
  if (!(await page.locator('#start').isVisible())) return;
  await page.click('#st-new');
  await page.waitForFunction(() => document.getElementById('start').hidden && !window.__oberon.work.busy);
  if (await page.locator('#tour').isVisible()) await page.click('#tour-end');
}

// `again`: what an earlier openApp gave, to start the app once more as the same user.
// `answers`: for dialogs that open as the app starts (see answerDialogs).
// `startPage`: stay on the start page.
async function openApp({ root = ROOT, again, answers, startPage } = {}) {
  const dir = again ? again.dir : fs.mkdtempSync(path.join(os.tmpdir(), 'oberon-app-'));
  const files = again ? again.files : makeMedia(dir);
  const app = await _electron.launch({
    executablePath: require(path.join(ROOT, 'node_modules', 'electron')),
    // Effects are drawn by the processor, so this also runs without a graphics card.
    args: [
      root,
      '--no-sandbox',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      // A made-up microphone that beeps, and no question whether it may be used.
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--user-data-dir=${path.join(dir, 'profile')}`,
    ],
    // Where Linux apps keep their settings: a Driftwave made up for a test listens in there.
    env: { ...process.env, XDG_CONFIG_HOME: path.join(dir, 'config') },
  });
  await app.evaluate((electron, documents) => electron.app.setPath('documents', documents), dir);
  if (answers) await answerDialogs(app, answers);
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForFunction(() => window.__oberon);
  await page.evaluate(noteStreams);
  if (!startPage) await passStartPage(page);
  const kill = async () => {
    // Not app.close(): after a failure the app may be busy, or asking a question.
    const gone = new Promise((done) => {
      app.process().once('exit', done);
    });
    app.process().kill('SIGKILL');
    await gone;
  };
  const close = async () => {
    await kill();
    await removeFolder(dir);
  };
  return { app, page, dir, files, errors, kill, close };
}

// What the editor holds right now, as plain data that can be compared.
function readState(page) {
  return page.evaluate(() => {
    const { tl, TRACKS, media, binFolders, view, project, sequences, stage } = window.__oberon;
    const round = (n) => (Number.isFinite(n) ? +n.toFixed(5) : null);
    // Effect ids depend on how long the library's thumbnails moved: leave them out.
    // What is drawn on the picture goes by how large that is on screen.
    const plainArea = ({ areaPath, ...rest }) => ({
      ...rest,
      ...(areaPath && {
        areaPath: Array.isArray(areaPath) ? areaPath.map((k) => ({ ...k, v: 'a shape' })) : 'a shape',
      }),
    });
    const plainEffect = ({ type, on, params, keys }) => ({
      ...{ type, on, params: plainArea(params) },
      ...(keys && { keys: plainArea(keys) }),
    });
    const clip = ({ m, ...rest }) => {
      const c = { file: m.name };
      for (const [k, v] of Object.entries(rest)) c[k] = typeof v === 'number' ? round(v) : v;
      c.effects = rest.effects.map(plainEffect);
      // An outline's name is another one every time.
      for (const e of c.effects) if (e.params.reel) e.params = { ...e.params, reel: 'an outline' };
      // Where a subject was seen differs a little from one computer to another.
      for (const e of c.effects) if (e.params.track) e.params = { ...e.params, track: 'where it is' };
      for (const e of c.effects) if (e.params.motion) e.params = { ...e.params, motion: 'how it moved' };
      // Where it was differs by a hair from one computer to the next.
      for (const e of c.effects) if (e.params.stuckAt) e.params = { ...e.params, stuckAt: 'a place' };
      if (rest.followed) c.followed = rest.followed.length;
      return c;
    };
    const text = (id) => document.getElementById(id).textContent;
    return {
      clips: tl.clips.map(clip),
      tracks: TRACKS.map((t) => ({ ...t, ...(t.effects && { effects: t.effects.map(plainEffect) }) })),
      selected: [...tl.selected],
      playhead: round(tl.playhead),
      markers: tl.markers.map(round),
      marks: [tl.markIn, tl.markOut].map((t) => t && round(t)),
      steps: [tl.undo.length, tl.redo.length],
      tool: tl.tool,
      snap: tl.snap,
      zoom: round(tl.zoom),
      viewer: view.mode,
      shape: project.preset,
      ...(sequences.length > 1 && {
        sequences: sequences.map((s) => [s.name, s.open, s === stage.now, round(s.info.duration)]),
      }),
      time: text('tc'),
      hint: text('hint'),
      bin: media.map((m) => [m.name, m.folder, round(m.markIn), round(m.markOut)]),
      folders: binFolders.map((f) => ({ ...f })),
      panels: [...document.querySelectorAll('.dock-group')].map((g) => g.dataset.panel),
    };
  });
}

// The place on screen for `seconds` on a track.
function placeOn(page, track, seconds) {
  return page.evaluate(
    ([id, t]) => {
      const lane = document.querySelector(`[data-track="${id}"]`).getBoundingClientRect();
      const left = document.getElementById('tl-content').getBoundingClientRect().left;
      return { x: left + t * window.__oberon.tl.zoom, y: lane.top + lane.height / 2 };
    },
    [track, seconds],
  );
}

// Answers the app's dialogs from now on: `save` and `open` are the files to
// pick, `button` the number of the button to press in a question.
function answerDialogs(app, answers) {
  return app.evaluate(({ dialog }, { save, open, button }) => {
    dialog.showSaveDialog = async () => ({ canceled: !save, filePath: save });
    dialog.showOpenDialog = async () => ({ canceled: !open, filePaths: open ? [open] : [] });
    dialog.showMessageBox = async (win, { message }) => {
      dialog.asked = message;
      return { response: button };
    };
  }, answers);
}

module.exports = { answerDialogs, openApp, passStartPage, readState, placeOn };
