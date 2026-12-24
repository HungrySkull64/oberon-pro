'use strict';
// Projects that don't say in which folders someone keeps their media
// (src/main/project-files.js and known-places.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openPlaces } = require('../src/main/known-places');
const { nearPath, writeProject, readProject, writeSafely } = require('../src/main/project-files');

function setUp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oberon-places-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (...way) => {
    const file = path.join(dir, ...way);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '');
    return file;
  };
  // The app on a computer, started again each time.
  const computer = (name) => () => openPlaces(path.join(dir, `${name}.json`), writeSafely);
  return { dir, put, computer };
}
const pathsIn = ({ media }) => media.map((m) => [m.path, m.missing]);

test('a project says no folders, and still finds its media', (t) => {
  const { dir, put, computer } = setUp(t);
  const mine = computer('mine');
  const clip = put('Lena', 'Secret trip', 'a.mp4');
  const film = path.join(dir, 'work', 'films', 'Film.oberon');
  fs.mkdirSync(path.dirname(film), { recursive: true });
  writeProject(film, { media: [{ path: clip }] }, mine());
  const text = fs.readFileSync(film, 'utf8');
  for (const word of ['Lena', 'Secret', path.basename(dir)]) assert.ok(!text.includes(word), word);
  assert.deepStrictEqual(pathsIn(readProject(film, mine())), [[clip, false]]);
  // Moved to another folder on this computer.
  const moved = path.join(dir, 'Film.oberon');
  fs.renameSync(film, moved);
  assert.deepStrictEqual(pathsIn(readProject(moved, mine())), [[clip, false]]);
  // A file that is gone, as on a drive that isn't plugged in, is still known.
  fs.rmSync(clip);
  assert.deepStrictEqual(pathsIn(readProject(moved, mine())), [[clip, true]]);
});

test('a project from before opens, and loses its folders when it is saved', (t) => {
  const { dir, put, computer } = setUp(t);
  const clip = put('Lena', 'a.mp4');
  const film = path.join(dir, 'x', 'y', 'Old.wavecut');
  fs.mkdirSync(path.dirname(film), { recursive: true });
  fs.writeFileSync(film, JSON.stringify({ media: [{ path: clip, near: '../../Lena/a.mp4' }] }));
  const data = readProject(film, computer('mine')());
  assert.deepStrictEqual(pathsIn(data), [[clip, false]]);
  writeProject(film, data, computer('mine')());
  assert.ok(!fs.readFileSync(film, 'utf8').includes('Lena'));
  assert.deepStrictEqual(pathsIn(readProject(film, computer('mine')())), [[clip, false]]);
});

test('a project that goes to someone else and back works on both computers', (t) => {
  const { dir, put, computer } = setUp(t);
  const [mine, theirs] = [computer('mine'), computer('theirs')];
  const [a, b] = [put('mine', 'v', 'a.mp4'), put('mine', 'v', 'b.mp4')];
  const film = path.join(dir, 'p', 'q', 'Film.oberon');
  fs.mkdirSync(path.dirname(film), { recursive: true });
  writeProject(film, { media: [{ path: a }, { path: b }] }, mine());
  const there = readProject(film, theirs());
  assert.deepStrictEqual(pathsIn(there), [
    ['a.mp4', true],
    ['b.mp4', true],
  ]);
  // They point to their own copy of one, and save.
  const own = put('theirs', 'v', 'a.mp4');
  there.media[0].path = own;
  writeProject(film, there, theirs());
  assert.deepStrictEqual(pathsIn(readProject(film, theirs())), [
    [own, false],
    ['b.mp4', true],
  ]);
  assert.deepStrictEqual(pathsIn(readProject(film, mine())), [
    [a, false],
    [b, false],
  ]);
});

test('saving works even when the list of places can not be written', (t) => {
  const { dir, put } = setUp(t);
  const clip = put('Media', 'a.mp4');
  const film = path.join(dir, 'Film.oberon');
  const full = openPlaces(path.join(dir, 'none.json'), () => {
    throw new Error('The disk is full');
  });
  writeProject(film, { media: [{ path: clip }] }, full);
  assert.deepStrictEqual(pathsIn(readProject(film, full)), [[clip, false]]);
});

test('keys that make no sense find nothing', (t) => {
  const { dir, computer } = setUp(t);
  const film = path.join(dir, 'Film.oberon');
  for (const known of ['x', [null, 7, '../../etc/passwd', '0'.repeat(24)], { a: 1 }]) {
    fs.writeFileSync(film, JSON.stringify({ media: [{ path: '/a.mp4', known }] }));
    assert.strictEqual(readProject(film, computer('mine')()).media[0].missing, true);
  }
});

test('only a place in the project folder, or right beside it, is written down', () => {
  const at = (dir, file) => nearPath(path.resolve(dir), path.resolve(file), path.resolve('/home/lena'));
  assert.strictEqual(at('/home/lena/Trip', '/home/lena/Trip/Media/a.mp4'), 'Media/a.mp4');
  assert.strictEqual(at('/home/lena/Trip/Edit', '/home/lena/Trip/Footage/a.mp4'), '../Footage/a.mp4');
  assert.strictEqual(at('/films/Edit', '/films/Footage/a.mp4'), '../Footage/a.mp4');
  assert.strictEqual(at('/home/lena/Trip/x/Edit', '/home/lena/Trip/a.mp4'), null, 'further away');
  assert.strictEqual(at('/home/lena/Documents', '/home/lena/Videos/a.mp4'), null, 'beside it, but at home');
  assert.strictEqual(at('/films', '/home/lena/a.mp4'), null, 'it would name who');
  assert.strictEqual(at('/', '/home/lena/a.mp4'), null, 'the same');
});
