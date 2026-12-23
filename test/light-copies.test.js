'use strict';
// Lighter copies of heavy videos: which videos get one, making it, and how much
// room they may take.
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { load } = require('./window-script');
const { copyName, copyFiles, listCopies, tooMany, removeCopy } = require('../src/main/light-copy-files');
const { copySize, piecesOf, makeCopy } = require('../src/main/light-copy-maker');
const { ffmpegPath } = require('../src/main/ffmpeg');

const { isHeavy, nextToLighten, pictureFile } = load(
  ['playback/strip-plan.js', 'media/light-copy-plan.js'],
  ['isHeavy', 'nextToLighten', 'pictureFile'],
);

const video = (width, height, fpsNum, more = {}) => ({
  path: `${width}`,
  kind: 'video',
  info: { duration: 10, video: { width, height, fpsNum, fpsDen: 1, codec: 'h264' } },
  ...more,
});

test('4K is heavy, full HD is not, and see-through video stays as it is', () => {
  assert.ok(isHeavy(video(3840, 2160, 24)));
  assert.ok(isHeavy(video(2160, 3840, 60)), 'standing up');
  assert.ok(!isHeavy(video(1920, 1080, 60)));
  assert.ok(!isHeavy(video(2560, 1440, 30)));
  const prores = video(3840, 2160, 24);
  prores.info.video.codec = 'prores';
  assert.ok(!isHeavy(prores));
  assert.ok(!isHeavy({ path: 'a', kind: 'video', info: null }));
});

test('videos in the edit come first, and each only once', () => {
  const [a, b, done] = [
    video(3840, 2160, 30),
    video(4096, 2160, 30),
    video(3840, 2160, 60, { light: { failed: true } }),
  ];
  assert.strictEqual(nextToLighten([done, a, b], new Set([b])), b);
  assert.strictEqual(nextToLighten([done, a, b], new Set()), a);
  assert.strictEqual(nextToLighten([done], new Set([done])), null);
});

test('exports take the original', () => {
  const m = video(3840, 2160, 30, { light: { file: 'copy' } });
  assert.strictEqual(pictureFile(m), 'copy');
  assert.strictEqual(pictureFile(m, true), '3840');
  assert.strictEqual(pictureFile({ ...m, light: { made: 0.5 } }), '3840');
});

test('a copy keeps the shape and is never bigger', () => {
  assert.deepStrictEqual(copySize(3840, 2160), [1920, 1080]);
  assert.deepStrictEqual(copySize(2160, 3840), [1080, 1920]);
  assert.deepStrictEqual(copySize(1280, 720), [1280, 720]);
  assert.deepStrictEqual(piecesOf({ fpsNum: 60000, fpsDen: 1001, duration: 41 }), { frames: 1199, count: 3 });
});

test('a changed file gets a new copy', () => {
  const stat = { size: 5, mtimeMs: 7 };
  assert.strictEqual(copyName('a', stat), copyName('a', { ...stat }));
  assert.notStrictEqual(copyName('a', stat), copyName('a', { ...stat, size: 6 }));
  assert.notStrictEqual(copyName('a', stat), copyName('a', stat, true), 'one from before copies kept 10 bits');
});

test('the longest unused copies make room, never those in use', () => {
  const copies = [
    { name: 'new', bytes: 4, used: 3 },
    { name: 'old', bytes: 4, used: 1 },
    { name: 'open', bytes: 4, used: 0 },
  ];
  assert.deepStrictEqual(tooMany(copies, 12, new Set()), []);
  assert.deepStrictEqual(tooMany(copies, 8, new Set(['open'])), ['old']);
  assert.deepStrictEqual(tooMany(copies, 1, new Set(['open'])), ['old', 'new']);
});

// Every frame of a video as one number: how bright it is.
function shades(ffmpeg, file) {
  const args = ['-v', 'error', '-i', file, '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-'];
  return [...execFileSync(ffmpeg, args)];
}

test('a copy has the same frames, also when it was stopped halfway', async (t) => {
  const ffmpeg = ffmpegPath();
  try {
    execFileSync(ffmpeg, ['-version'], { stdio: 'ignore' });
  } catch {
    t.skip('FFmpeg not found');
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-light-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'film.mp4');
  // 41 s, each frame another shade.
  const picture = "color=black:s=320x180:r=10:d=41,geq=lum='16+mod(N*7,200)':cb=128:cr=128";
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', picture, '-g', '50', file]);
  const files = copyFiles(dir, 'copy');
  const make = (progress) =>
    makeCopy({
      ffmpeg,
      file,
      video: { width: 320, height: 180, fpsNum: 10, fpsDen: 1, duration: 41 },
      files,
      progress,
    });
  const first = make(() => first.stop());
  assert.strictEqual(await first.done, false);
  assert.ok(!fs.existsSync(files.done));
  assert.deepStrictEqual(
    listCopies(dir)
      .map((c) => c.name)
      .sort(),
    ['copy', 'film'],
  );
  const steps = [];
  assert.strictEqual(await make((p) => steps.push(p)).done, true);
  assert.strictEqual(steps.length, 2, 'went on after the first piece');
  assert.deepStrictEqual(
    fs.readdirSync(dir).filter((f) => f.startsWith('copy')),
    ['copy.mp4'],
  );
  const [want, got] = [shades(ffmpeg, file), shades(ffmpeg, files.done)];
  assert.strictEqual(got.length, want.length);
  assert.ok(
    want.every((shade, i) => Math.abs(shade - got[i]) < 3),
    'the same frame at every place',
  );
  removeCopy(dir, 'copy');
  assert.deepStrictEqual(fs.readdirSync(dir), ['film.mp4']);
});

test('the copy of a 10-bit video has 10 bits', async (t) => {
  const ffmpeg = ffmpegPath();
  if (spawnSync(ffmpeg, ['-version']).status !== 0) {
    t.skip('FFmpeg not found');
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-light-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'film.mov');
  const picture = 'color=gray:s=320x180:r=10:d=1,format=yuv422p10le';
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', picture, '-c:v', 'prores_ks', file]);
  const files = copyFiles(dir, 'copy');
  const video = { width: 320, height: 180, fpsNum: 10, fpsDen: 1, duration: 1, deep: true };
  assert.strictEqual(await makeCopy({ ffmpeg, file, video, files, progress: () => {} }).done, true);
  assert.match(spawnSync(ffmpeg, ['-i', files.done]).stderr.toString(), /Video: h264.* yuv420p10le/);
});
