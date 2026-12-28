'use strict';
// Files from other people: what a video, a project or its media list may not do.
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { planCollect } = require('../src/main/collect-files');
const { engine } = require('../src/main/engine');
const { exportPlace } = require('../src/main/export-files');
const { ffmpegPath, inputArgs, startReading, FORMATS } = require('../src/main/ffmpeg');
const { MEDIA_EXT, kindOf } = require('../src/main/media-kinds');
const { computerIn, computersIn } = require('../src/main/network-places');
const { load } = require('./window-script');

const ffmpeg = ffmpegPath();
const noFfmpeg = spawnSync(ffmpeg, ['-version']).status !== 0;

function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oberon-untrusted-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return (name) => path.join(dir, name);
}

test('the app and the engine open the same kinds of file', () => {
  assert.strictEqual(FORMATS, engine.mediaFormats());
});

test('nothing hands FFmpeg a media file without those limits', () => {
  const main = path.join(__dirname, '..', 'src', 'main');
  const having = (words, except) =>
    fs
      .readdirSync(main, { recursive: true })
      .filter((f) => f.endsWith('.js') && f !== 'ffmpeg.js' && !except.includes(f))
      .filter((f) => words.test(fs.readFileSync(path.join(main, f), 'utf8')));
  // The speed check makes up its own videos, and films were recorded by the app itself.
  assert.deepStrictEqual(having(/'-i'/, ['speed-check.js']), [], 'use startReading()');
  assert.deepStrictEqual(having(/inputArgs\(/, ['film-file.js']), [], 'use startReading()');
});

test('every kind of file the app takes still opens', { skip: noFfmpeg }, async (t) => {
  const at = folder(t);
  const picture = ['-f', 'lavfi', '-i', 'testsrc=s=128x96:r=25:d=0.2'];
  const sound = ['-f', 'lavfi', '-i', 'sine=d=0.5:r=48000'];
  const only = { '3gp': ['-c:v', 'mpeg4', '-an'], flv: ['-c:v', 'flv', '-an'], opus: ['-c:a', 'libopus'] };
  for (const ext of MEDIA_EXT) {
    const file = at(`a.${ext}`);
    const kind = kindOf(file);
    const inputs = { video: [...picture, ...sound], audio: sound, image: picture }[kind];
    const one = kind === 'image' ? ['-frames:v', '1'] : [];
    execFileSync(ffmpeg, ['-v', 'error', ...inputs, ...(only[ext] || []), ...one, file]);
    const info = await engine.probe(ffmpeg, file);
    assert.ok(kind === 'audio' ? info.audio : info.video, ext);
  }
});

test('a list of other files with the name of a video is refused', { skip: noFfmpeg }, (t) => {
  const at = folder(t);
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=0.5', at('private.wav')]);
  fs.writeFileSync(at('list.mp4'), 'ffconcat version 1.0\nfile private.wav\n');
  const read = (...input) => spawnSync(ffmpeg, ['-v', 'error', ...input, '-f', 'null', '-']).status;
  assert.strictEqual(read('-i', at('list.mp4')), 0, 'FFmpeg by itself follows the list');
  assert.notStrictEqual(read(...inputArgs(at('list.mp4'))), 0);
  assert.strictEqual(read(...inputArgs(at('private.wav'))), 0);
});

// What FFmpeg makes of `file` when it is also told to read `other`, by its name.
async function heard(file, other) {
  const before = ['-protocol_whitelist', 'file', ...(other ? ['-i', other] : [])];
  const proc = startReading(ffmpeg, { before, file, after: ['-map', '0:a', '-f', 's16le'] });
  let bytes = 0;
  for await (const chunk of proc.stdout) bytes += chunk.length;
  return bytes;
}

test('FFmpeg reads the file it is given', { skip: noFfmpeg }, async (t) => {
  const at = folder(t);
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=0.5:r=48000', at('a.wav')]);
  assert.strictEqual(await heard(at('a.wav')), 48000);
});

const notSealed = process.platform !== 'win32' && 'only on Windows so far';
test('on Windows FFmpeg can read no other file', { skip: noFfmpeg || notSealed }, async (t) => {
  const at = folder(t);
  for (const f of ['a.wav', 'private.wav'])
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=0.5:r=48000', at(f)]);
  assert.strictEqual(await heard(at('a.wav'), at('private.wav')), 0);
});

test('collecting a project copies media and nothing else', (t) => {
  const at = folder(t);
  for (const f of ['film.mp4', 'id_rsa']) fs.writeFileSync(at(f), 'x');
  const plan = planCollect([{ path: at('film.mp4') }, { path: at('id_rsa') }]);
  assert.deepStrictEqual([plan.files.map((f) => f.name), plan.missing], [['film.mp4'], ['id_rsa']]);
});

test('an export is always a video or sound file', () => {
  assert.throws(() => exportPlace({ folder: os.tmpdir(), name: 'a', ext: 'exe' }, os.tmpdir()), /can't make/);
});

test('which paths lead to another computer', () => {
  const on = (file) => computerIn(file, 'win32');
  for (const here of ['C:\\Films\\a.mp4', 'd:/a.mp4', '/Users/lux/a.mp4', '\\Films\\a.mp4'])
    assert.strictEqual(on(here), null);
  for (const there of ['\\\\NAS\\films\\a.mp4', '//nas/films/a.mp4', '\\/nas\\films'])
    assert.strictEqual(on(there), 'nas');
  // Other ways to write the same, which no project saves: asked about as they are.
  for (const odd of [
    '\\\\?\\UNC\\nas\\a.mp4',
    '\\\\.\\UNC\\nas\\a',
    '\\??\\UNC\\nas\\a',
    'file:\\\\nas\\a.mp4',
    'http://nas/a',
  ])
    assert.strictEqual(on(odd), odd);
  assert.strictEqual(computerIn('//nas/films/a.mp4', 'linux'), null);
});

test('the other computers in a project, but not the one it is on', () => {
  const data = {
    media: [
      { path: 'C:\\a.mp4', near: '..\\a.mp4' },
      { path: '\\\\nas\\a.mp4' },
      { path: 'C:\\b.mp4', near: '//evil/share/b.mp4' },
      null,
      { path: 3 },
    ],
  };
  assert.deepStrictEqual(computersIn(data, 'C:\\films\\x.oberon', 'win32'), ['nas', 'evil']);
  assert.deepStrictEqual(computersIn(data, '\\\\NAS\\films\\x.oberon', 'win32'), ['evil']);
  assert.deepStrictEqual(computersIn(null, 'C:\\x.oberon', 'win32'), []);
});

test('a description of a file that makes no sense is not trusted', () => {
  const { isInfo } = load(['areas/loops.js', 'project/effect-values.js', 'project/project-file.js'], ['isInfo']);
  const video = { codec: 'h264', width: 640, height: 360, fpsNum: 30, fpsDen: 1 };
  for (const good of [{ duration: 9, video }, { duration: null, video, audio: { codec: 'aac' } }, { video }])
    assert.ok(isInfo(good), JSON.stringify(good));
  for (const bad of [
    'x',
    { duration: -1 },
    { duration: Infinity, video },
    { duration: 9, video: { ...video, width: 0 } },
    { duration: 9, video: { ...video, fpsNum: '30' } },
    { duration: 9, audio: 'aac' },
  ])
    assert.ok(!isInfo(bad), JSON.stringify(bad));
});

test('the window tells files on other computers from its own', () => {
  const { isElsewhere } = require('../src/main/guard');
  for (const url of ['file://nas/share/a.png', 'file:////nas/share/a.png', 'file:///%5C%5Cnas/share/a.png'])
    assert.ok(isElsewhere(url, ''), url);
  for (const url of ['file:///C:/films/a.png', 'file:///films/a.png', 'http://nas/a.png'])
    assert.ok(!isElsewhere(url, ''), url);
  assert.ok(!isElsewhere('file://nas/apps/index.html', 'nas'), 'the app itself may be on one');
  assert.ok(isElsewhere('file://other/apps/index.html', 'nas'));
});
