'use strict';
// Recording a camera or the screen: which moment each picture belongs to, where it goes
// (src/app/record/film.js), and its files (src/main/film-file.js).
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { load, plain } = require('./window-script');
const { ffmpegPath } = require('../src/main/ffmpeg');
const { newFilm, openPictures, unfinishedFilms, finishFilm } = require('../src/main/film-file');
const { openVoiceFile } = require('../src/main/voice-file');

const nothing = () => {};
const page = (project = { w: 1920, h: 1080, fps: 30 }) =>
  load(
    [
      ...['tracks', 'timeline', 'links', 'edits'].map((f) => `timeline/${f}.js`),
      ...['project/settings.js', 'viewer/on-picture.js', 'record/take.js', 'record/film.js'],
    ],
    ['tl', 'filmClock', 'filmSlots', 'cameraPlace', 'placeInFrame', 'placeFilms', 'tracksOf', 'undo'],
    {
      ...{ project, AUDIO_RATE: 48000, setStatusHint: nothing, useSettings: nothing, isSequence: () => false },
      ...{ renderTimeline: nothing, renderEffects: nothing, programEdited: nothing, checkPlaced: nothing },
      makeEffect: (type, params) => ({ type, params }),
    },
  );

test('a picture belongs to the moment it was taken, however late it comes', () => {
  const clock = page().filmClock();
  // The camera's clock began 5 s before the window's; sound time is 100 s ahead of it.
  const taken = (ms, late) => clock((ms + 5000) * 1000, ms + late, 100 + (ms + late) / 1000);
  taken(0, 10);
  assert.ok(Math.abs(taken(1000, 10) - 101.01) < 1e-3);
  assert.ok(Math.abs(taken(2000, 200) - 102.01) < 1e-3, 'the window was busy');
});

// Films pictures taken at `times` and says which one shows at every moment.
function filmed(slots, times, end) {
  const film = [];
  times.forEach((t, i) => {
    const { again, use } = slots.add(t);
    for (let n = 0; n < again; n++) film.push(i - 1);
    if (use) film.push(i);
  });
  for (let n = slots.end(end); n > 0; n--) film.push(times.length - 1);
  return film;
}

test('a film has a picture for every moment', () => {
  const { filmSlots } = page();
  const every = (ms, count) => Array.from({ length: count }, (_, i) => (i * ms) / 1000);
  assert.strictEqual(filmed(filmSlots(30), every(1000 / 30, 300), 10).length, 300);
  // Half as many pictures, as in the dark, and twice as many.
  assert.strictEqual(filmed(filmSlots(30), every(1000 / 15, 150), 10).length, 300);
  assert.ok(filmed(filmSlots(30), every(1000 / 60, 600), 10).length - 300 <= 1);
  // A screen on which nothing moves for 9 seconds.
  const still = filmed(filmSlots(30), [0.5, 9.5], 10);
  assert.deepStrictEqual([still.length, still[200], still[290]], [300, 0, 1]);
});

test('no picture is ever a frame or more from its moment', () => {
  const uneven = Array.from({ length: 400 }, (_, i) => i / 24 + 0.012 * Math.sin(i * 7));
  filmed(page().filmSlots(30), uneven, 16.6).forEach((i, n) => {
    if (i >= 0) assert.ok(uneven[i] - n / 30 < 1 / 30 + 0.001 && n / 30 - uneven[i] < 2 / 24, `${n}`);
  });
});

test('the camera fills the frame, or sits in a corner clear of the edges', () => {
  const hd = { w: 1280, h: 720 };
  const wide = { w: 3840, h: 2160 };
  const tall = { w: 1080, h: 1920 };
  const { cameraPlace, placeInFrame } = page();
  assert.deepStrictEqual(plain(cameraPlace(hd, wide, false)), { x: 0, y: 0, scale: 100 });
  const filled = placeInFrame(cameraPlace(hd, tall, false), hd, tall);
  assert.ok(filled.h >= 1 && filled.h < 1.01 && filled.w > 3);
  for (const frame of [wide, tall]) {
    const r = placeInFrame(cameraPlace(hd, frame, true), hd, frame);
    assert.ok(r.x > 0.3 && r.y > 0.3 && r.x + r.w < 0.96 && r.y + r.h < 0.96, JSON.stringify(r));
    assert.ok(Math.abs((r.w * frame.w) / (r.h * frame.h) - 16 / 9) < 0.01, 'keeps its shape');
  }
});

const film = (name) => ({
  ...{ name, kind: 'video' },
  info: { duration: 4, video: { width: 1280, height: 720 }, ...(name === 'Camera' && { audio: {} }) },
});
const where = (clips) => clips.map((c) => [c.m.name, c.track, c.use]);

test('the screen goes under the camera, and the sound on a free track', () => {
  const t = page();
  const films = [{ m: film('Screen') }, { m: film('Camera'), place: { x: 600, y: 300, scale: 28 } }];
  const onEmpty = t.placeFilms(films, 0);
  assert.deepStrictEqual(plain(where(onEmpty)), [
    ['Screen', 'V1', null],
    ['Camera', 'V2', 'video'],
    ['Camera', 'A1', 'audio'],
  ]);
  assert.strictEqual(onEmpty[1].effects[0].params.scale, 28);
  // Over what is there, whose sound stays.
  const again = t.placeFilms([films[1]], 2);
  assert.deepStrictEqual(plain(where(again)), [
    ['Camera', 'V3', 'video'],
    ['Camera', 'A2', 'audio'],
  ]);
  assert.strictEqual(t.placeFilms([films[1]], 2)[0].track, 'V4');
  t.undo();
  assert.deepStrictEqual([t.tl.clips.length, t.tracksOf('video').length], [5, 3], 'one undo takes it all back');
});

// The pictures in a plain H.264 file in which each begins with a mark.
function picturesIn(file) {
  const all = fs.readFileSync(file);
  const mark = Buffer.of(0, 0, 0, 1, 9);
  const starts = [];
  for (let at = all.indexOf(mark); at >= 0; at = all.indexOf(mark, at + 1)) starts.push(at);
  return starts.map((at, i) => all.subarray(at, starts[i + 1]));
}

test('a film cut short by a crash can still be finished', async () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-film-')), 'new');
  const files = newFilm(dir, 'Camera');
  const pictures = [
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=320x180:r=25:d=2',
    '-c:v',
    'libx264',
    '-x264-params',
    'bframes=0:aud=1',
  ];
  const whole = path.join(dir, 'whole.h264');
  execFileSync(ffmpegPath(), ['-v', 'error', ...pictures, '-f', 'h264', whole]);
  const film = openPictures(files.raw, { w: 320, h: 180, fps: 25 });
  picturesIn(whole).forEach(film.write);
  film.close();
  fs.rmSync(whole);
  const sound = openVoiceFile(files.sound, 48000);
  sound.write(new Float32Array(48000));
  sound.close();
  assert.strictEqual(path.basename(newFilm(dir, 'Camera').done), 'Camera 2.mp4');
  const [found] = unfinishedFilms(dir);
  assert.deepStrictEqual(found, files);
  const done = await finishFilm(ffmpegPath(), found);
  assert.deepStrictEqual(fs.readdirSync(dir), ['Camera 1.mp4'], 'what it was recorded in is gone');
  const crc = (map) =>
    execFileSync(ffmpegPath(), ['-v', 'error', '-i', done, '-map', map, '-f', 'framecrc', '-'], { encoding: 'utf8' })
      .split('\n')
      .filter((l) => /^0,/.test(l));
  const times = crc('0:v').map((l) => +l.split(',')[2] / +l.split(',')[3]);
  assert.deepStrictEqual(times, [...times.keys()], 'one picture after the other');
  assert.strictEqual(times.length, 50);
  const seconds = crc('0:a').reduce((n, l) => n + +l.split(',')[3], 0) / 48000;
  assert.ok(Math.abs(seconds - 1) < 0.1, `${seconds} s of sound`);
  assert.deepStrictEqual(unfinishedFilms(dir), []);
  fs.rmSync(path.dirname(dir), { recursive: true });
});
