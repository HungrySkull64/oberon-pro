'use strict';
// The media bin's folders (src/app/media/bin-tree.js) and reading dropped folders.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { load } = require('./window-script');
const { listFolder } = require('../src/main/folders');
const t = load('media/bin-tree.js', [
  'binRows',
  'binInside',
  'binAddFolder',
  'binFolderNamed',
  'binMove',
  'binDropFolder',
  'binSortByKind',
  'binFreeName',
]);

const item = (name, kind = 'video', folder = null) => ({ name, kind, folder });
const show = (folders, items) =>
  t
    .binRows(folders, items)
    .map((r) => `${'  '.repeat(r.depth)}${r.folder ? `[${r.folder.name}]` : r.item.name}`)
    .join('\n');

test('sorting files by kind makes the folders once and leaves filed clips alone', () => {
  const folders = [];
  const mine = t.binAddFolder(folders, 'Trip');
  const items = [item('a.mp4'), item('b.jpg', 'image'), item('c.mp3', 'audio'), item('d.mp4', 'video', mine.id)];
  t.binSortByKind(folders, items);
  items.push(item('e.mp4'));
  t.binSortByKind(folders, items);
  assert.strictEqual(
    show(folders, items),
    '[Audio]\n  c.mp3\n[Photos]\n  b.jpg\n[Trip]\n  d.mp4\n[Videos]\n  a.mp4\n  e.mp4',
  );
});

test('closed folders hide what is inside but still count it', () => {
  const folders = [];
  const a = t.binAddFolder(folders, 'A');
  const b = t.binAddFolder(folders, 'B', a.id);
  const items = [item('x', 'video', b.id), item('y')];
  a.open = false;
  assert.strictEqual(show(folders, items), '[A]\ny');
  assert.strictEqual(t.binRows(folders, items)[0].count, 1);
});

test('a folder cannot be moved into itself or its own folders', () => {
  const folders = [];
  const a = t.binAddFolder(folders, 'A');
  const b = t.binAddFolder(folders, 'B', a.id);
  t.binMove(folders, [a], b.id);
  t.binMove(folders, [a], a.id);
  assert.strictEqual(a.parent, null);
  t.binMove(folders, [b], null);
  assert.strictEqual(b.parent, null);
});

test('removing a folder keeps its clips and folders, one level up', () => {
  const folders = [];
  const a = t.binAddFolder(folders, 'A');
  const b = t.binAddFolder(folders, 'B', a.id);
  t.binAddFolder(folders, 'C', b.id);
  const items = [item('x', 'video', b.id)];
  t.binDropFolder(folders, items, b);
  assert.strictEqual(show(folders, items), '[A]\n  [C]\n  x');
});

test('names next to each other stay different', () => {
  const folders = [];
  assert.strictEqual(t.binAddFolder(folders, 'New folder').name, 'New folder');
  assert.strictEqual(t.binAddFolder(folders, 'new folder').name, 'new folder 2');
  assert.strictEqual(t.binFreeName(folders, null, 'New folder', folders[0]), 'New folder');
});

test('reading a dropped folder', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-'));
  try {
    fs.mkdirSync(path.join(dir, 'music'));
    fs.mkdirSync(path.join(dir, 'empty'));
    for (const f of ['b10.mp4', 'b2.mp4', 'notes.txt', '.hidden.mp4', 'music/song.mp3'])
      fs.writeFileSync(path.join(dir, f), '');
    const got = await listFolder(dir, (n) => /\.mp[34]$/.test(n));
    assert.deepStrictEqual(
      got.files.map((f) => path.basename(f)),
      ['b2.mp4', 'b10.mp4'],
    );
    assert.deepStrictEqual(
      got.folders.map((f) => f.name),
      ['music'],
    );
    assert.strictEqual(await listFolder(path.join(dir, 'b2.mp4'), () => true), null);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test('sequences come first, above the folders beside them', () => {
  const folders = [];
  const f = t.binAddFolder(folders, 'Trip');
  const items = [
    item('a.mp4'),
    item('Film', 'sequence'),
    item('b.mp4', 'video', f.id),
    item('Day 1', 'sequence', f.id),
  ];
  const names = t.binRows(folders, items).map((r) => (r.folder || r.item).name);
  assert.deepStrictEqual([...names], ['Film', 'Trip', 'Day 1', 'b.mp4', 'a.mp4']);
});
