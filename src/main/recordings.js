'use strict';
// Recording a voice, a camera and the screen: where the files go, which screen is
// filmed, and asking a Mac for its microphone and camera.
const { app, desktopCapturer, systemPreferences } = require('electron');
const path = require('path');
const { ffmpegPath } = require('./ffmpeg');
const { newFilm, unfinishedFilms, finishFilm, dropFilm } = require('./film-file');
const { newVoiceFile } = require('./voice-file');

const folder = () => path.join(app.getPath('documents'), 'Oberon Pro Recordings');

// Windows asks by itself, or has it in its settings.
const allowed = (what) => (process.platform === 'darwin' ? systemPreferences.askForMediaAccess(what) : true);

// ---------- Screens ----------

let screen = null; // the one to film next, picked in the recording bar

const findScreens = () => desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });

// The window gets a screen only just after one was picked, and only that one.
function filmScreens(session) {
  session.setDisplayMediaRequestHandler(async (ask, answer) => {
    const wanted = screen;
    screen = null;
    const found = wanted && (await findScreens().catch(() => [])).find((s) => s.id === wanted);
    answer(found ? { video: found } : null);
  });
}

// ---------- Films ----------

const films = new Map(); // those being recorded, by the file of their pictures

function startFilm(e, kind) {
  const files = newFilm(folder(), kind === 'screen' ? 'Screen' : 'Camera');
  films.set(files.raw, files);
  // If the window stops, it is one to rescue when it is open again.
  e.sender.once('render-process-gone', () => films.delete(files.raw));
  return files;
}

function endFilm(raw, end) {
  const files = films.get(raw);
  if (!files) throw new Error('There is no such recording');
  films.delete(raw);
  return end(files);
}

// Finishes what a crash cut short, and gives the files.
let rescuing = null; // one at a time

async function rescue() {
  const saved = [];
  for (const files of unfinishedFilms(folder())) {
    if (films.has(files.raw)) continue;
    films.set(files.raw, files);
    saved.push(await endFilm(files.raw, (f) => finishFilm(ffmpegPath(), f)).catch(() => null));
  }
  return saved.filter(Boolean);
}

function rescueFilms() {
  rescuing ||= rescue().finally(() => {
    rescuing = null;
  });
  return rescuing;
}

function registerRecordings(ipcMain) {
  ipcMain.handle('voice:allowed', () => allowed('microphone'));
  ipcMain.handle('voice:new-file', () => newVoiceFile(folder()));
  ipcMain.handle('film:allowed', () => allowed('camera'));
  ipcMain.handle('film:screens', async () => (await findScreens()).map(({ id, name }) => ({ id, name })));
  ipcMain.handle('film:pick-screen', (e, id) => {
    screen = id;
  });
  ipcMain.handle('film:start', startFilm);
  ipcMain.handle('film:finish', (e, raw) => endFilm(raw, (files) => finishFilm(ffmpegPath(), files)));
  ipcMain.handle('film:discard', (e, raw) => endFilm(raw, dropFilm));
  ipcMain.handle('film:rescue', rescueFilms);
}

module.exports = { registerRecordings, filmScreens };
