'use strict';
// Collecting a project into one folder (src/main/collect-files.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { planCollect, collectInto } = require('../src/main/collect-files');
const { openPlaces } = require('../src/main/known-places');
const { readProject } = require('../src/main/project-files');

function setUp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oberon-collect-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (file, text) => {
    const full = path.join(dir, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
    return { path: full, name: path.basename(full) };
  };
  const out = path.join(dir, 'out');
  fs.mkdirSync(out);
  return { dir, put, out, places: openPlaces(path.join(dir, 'places.json'), fs.writeFileSync) };
}

test('everything is copied once, and names never collide', async (t) => {
  const { dir, put, out, places } = setUp(t);
  const a = put('phone/clip.mp4', 'one');
  const b = put('camera/CLIP.mp4', 'two!');
  const gone = { path: path.join(dir, 'gone.mp4'), name: 'gone.mp4' };
  const seen = [];
  const made = await collectInto(
    out,
    'Trip',
    { media: [a, b, a, gone], clips: [] },
    { places, progress: (p) => seen.push(p) },
  );
  assert.deepStrictEqual(fs.readdirSync(made.folder).sort(), ['Media', 'Trip.oberon']);
  assert.deepStrictEqual(fs.readdirSync(path.join(made.folder, 'Media')).sort(), ['CLIP 2.mp4', 'clip.mp4']);
  assert.deepStrictEqual([made.bytes, made.missing, seen.at(-1)], [7, ['gone.mp4'], 1]);
  assert.strictEqual(fs.readFileSync(a.path, 'utf8'), 'one', 'the original stays');
  assert.ok(!fs.readFileSync(made.file, 'utf8').includes(path.basename(dir)), 'it says nothing about this computer');

  // On another computer: somewhere else, with none of the old files.
  const moved = path.join(dir, 'other computer');
  fs.renameSync(made.folder, moved);
  fs.rmSync(path.join(dir, 'phone'), { recursive: true });
  const { media } = readProject(path.join(moved, 'Trip.oberon'), places);
  assert.deepStrictEqual(media.map((m) => [path.relative(moved, m.path), m.missing]).slice(0, 3), [
    [path.join('Media', 'clip.mp4'), false],
    [path.join('Media', 'CLIP 2.mp4'), false],
    [path.join('Media', 'clip.mp4'), false],
  ]);
  assert.strictEqual(media[3].missing, true);
});

test('a folder that is already there is never touched', async (t) => {
  const { put, out, places } = setUp(t);
  put('out/Trip/mine.txt', 'keep');
  const made = await collectInto(out, 'Trip', { media: [] }, { places });
  assert.strictEqual(path.basename(made.folder), 'Trip 2');
  assert.deepStrictEqual(fs.readdirSync(path.join(out, 'Trip')), ['mine.txt']);
});

test('stopping leaves nothing behind', async (t) => {
  const { put, out, places } = setUp(t);
  const media = [put('a.mp4', 'aaaa'), put('b.mp4', 'bbbb')];
  const stop = new AbortController();
  const copying = collectInto(out, 'Trip', { media }, { places, signal: stop.signal, progress: () => stop.abort() });
  await assert.rejects(copying);
  assert.deepStrictEqual(fs.readdirSync(out), []);
  assert.ok(media.every((m) => fs.existsSync(m.path)));
});

test('web addresses and folders are not files to copy', () => {
  const plan = planCollect([{ path: 'http://x/y.mp4' }, { path: os.tmpdir() }]);
  assert.deepStrictEqual([plan.files.length, plan.missing.length], [0, 2]);
});

test('copies lose where they were filmed, and the originals keep it', async (t) => {
  const { put, out, places } = setUp(t);
  const box = (type, inside) => String.fromCharCode(0, 0, 0, inside.length + 8) + type + inside;
  const text = box('ftyp', 'isom') + box('moov', box('udta', box('@xyz', '+52.5200+013.4050/')));
  const media = [put('a.mp4', ''), put('b.mts', 'G')];
  const bytes = Buffer.from(text.replace('@', '\xa9'), 'latin1');
  fs.writeFileSync(media[0].path, bytes);
  const made = await collectInto(out, 'Trip', { media }, { places });
  assert.ok(fs.readFileSync(media[0].path).equals(bytes));
  const copy = fs.readFileSync(path.join(made.folder, 'Media', 'a.mp4'));
  assert.deepStrictEqual([copy.length, copy.includes('52.52')], [bytes.length, false]);
  assert.deepStrictEqual(made.unsure, ['b.mts'], 'and it says which may still have it');
});
