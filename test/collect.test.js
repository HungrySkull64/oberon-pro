'use strict';
// Collecting a project into one folder (src/main/collect-files.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { planCollect, collectInto } = require('../src/main/collect-files');
const { readProject } = require('../src/main/project-files');

function setUp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-collect-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (file, text) => {
    const full = path.join(dir, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
    return { path: full, name: path.basename(full) };
  };
  const out = path.join(dir, 'out');
  fs.mkdirSync(out);
  return { dir, put, out };
}

test('everything is copied once, and names never collide', async (t) => {
  const { dir, put, out } = setUp(t);
  const a = put('phone/clip.mp4', 'one');
  const b = put('camera/CLIP.mp4', 'two!');
  const gone = { path: path.join(dir, 'gone.mp4'), name: 'gone.mp4' };
  const seen = [];
  const made = await collectInto(out, 'Trip', { media: [a, b, a, gone], clips: [] }, { progress: (p) => seen.push(p) });
  assert.deepStrictEqual(fs.readdirSync(made.folder).sort(), ['Media', 'Trip.wavecut']);
  assert.deepStrictEqual(fs.readdirSync(path.join(made.folder, 'Media')).sort(), ['CLIP 2.mp4', 'clip.mp4']);
  assert.deepStrictEqual([made.bytes, made.missing, seen.at(-1)], [7, ['gone.mp4'], 1]);
  assert.strictEqual(fs.readFileSync(a.path, 'utf8'), 'one', 'the original stays');

  // On another computer: somewhere else, with none of the old files.
  const moved = path.join(dir, 'other computer');
  fs.renameSync(made.folder, moved);
  fs.rmSync(path.join(dir, 'phone'), { recursive: true });
  const { media } = readProject(path.join(moved, 'Trip.wavecut'));
  assert.deepStrictEqual(media.map((m) => [path.relative(moved, m.path), m.missing]).slice(0, 3), [
    [path.join('Media', 'clip.mp4'), false],
    [path.join('Media', 'CLIP 2.mp4'), false],
    [path.join('Media', 'clip.mp4'), false],
  ]);
  assert.strictEqual(media[3].missing, true);
});

test('a folder that is already there is never touched', async (t) => {
  const { put, out } = setUp(t);
  put('out/Trip/mine.txt', 'keep');
  const made = await collectInto(out, 'Trip', { media: [] });
  assert.strictEqual(path.basename(made.folder), 'Trip 2');
  assert.deepStrictEqual(fs.readdirSync(path.join(out, 'Trip')), ['mine.txt']);
});

test('stopping leaves nothing behind', async (t) => {
  const { put, out } = setUp(t);
  const media = [put('a.mp4', 'aaaa'), put('b.mp4', 'bbbb')];
  const stop = new AbortController();
  const copying = collectInto(out, 'Trip', { media }, { signal: stop.signal, progress: () => stop.abort() });
  await assert.rejects(copying);
  assert.deepStrictEqual(fs.readdirSync(out), []);
  assert.ok(media.every((m) => fs.existsSync(m.path)));
});

test('web addresses and folders are not files to copy', () => {
  const plan = planCollect([{ path: 'http://x/y.mp4' }, { path: os.tmpdir() }]);
  assert.deepStrictEqual([plan.files.length, plan.missing.length], [0, 2]);
});
