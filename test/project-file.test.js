'use strict';
// Project files: the data in them (src/app/project/project-file.js) and how
// they are kept on disk (src/main/project-files.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { load, plain } = require('./window-script');
const disk = require('../src/main/project-files');

const w = load(
  [
    'timeline/tracks.js',
    'timeline/timeline.js',
    'timeline/speed.js',
    'color/curve.js',
    'color/lut.js',
    'export/plan.js',
    'project/settings.js',
    'sequences/sequences.js',
    'shapes/made.js',
    'subject/reel.js',
    'project/project-file.js',
  ],
  ['packProject', 'unpackProject', 'projectWork', 'PROJECT_FORMAT', 'MADE_MEDIA', 'isMade', 'makeSequence'],
  { project: {} },
);
const { projectWork, PROJECT_FORMAT, MADE_MEDIA, isMade, makeSequence } = w;

// Most tests are about a project with one sequence, so its parts are laid out flat.
function packProject({ project: settings, tl, tracks, ...rest }) {
  const s = makeSequence(1, 'Sequence 1', { settings, tracks });
  Object.assign(s.work, tl);
  return w.packProject({ sequences: [s], now: s, ...rest });
}
function unpackProject(data, known) {
  const { sequences, ...rest } = w.unpackProject(data, known);
  const [{ settings, tracks, work }] = sequences;
  return { ...rest, settings, tracks, ...work };
}
const known = {
  effect: (t) => ['blur', 'text'].includes(t),
  layer: (t) => t === 'text',
  transition: (t) => t === 'wipe',
};

function sample() {
  const m = {
    path: '/films/a.mp4',
    name: 'a.mp4',
    kind: 'video',
    folder: 2,
    info: { duration: 9 },
    peaks: [1],
    thumb: {},
  };
  const effects = [
    { id: 4, type: 'blur', on: true, params: { size: 3 }, keys: { size: [{ t: 1, v: 2, ease: 'in' }] } },
  ];
  const clip = { id: 7, m, track: 'V1', start: 1, in: 2, out: 5, effects, tin: 0.5, tout: 0, tinKind: 'wipe', link: 3 };
  const tl = { clips: [clip], markers: [1.5], markIn: 1, markOut: null, playhead: 2, zoom: 80 };
  const folders = [
    { id: 1, name: 'Trip', parent: null, open: true },
    { id: 2, name: 'Day 1', parent: 1, open: false },
  ];
  const tracks = [
    { id: 'V1', kind: 'video', h: 70, mute: true },
    { id: 'A1', kind: 'audio' },
  ];
  return {
    project: { preset: '9:16', w: 1080, h: 1920, rate: '30/1', fps: 30, volume: -3, mono: true, soundRate: 44100 },
    tl,
    media: [m],
    folders,
    tracks,
  };
}
const packed = () => plain(packProject(sample()));

test('everything in an edit comes back', () => {
  const s = sample();
  const p = unpackProject(packed(), known);
  const { m, ...clip } = p.clips[0];
  const { m: before, ...rest } = s.tl.clips[0];
  assert.deepStrictEqual(plain(clip), plain(rest));
  assert.strictEqual(m, p.media[0], 'the clip uses the very item in the bin');
  assert.strictEqual(m.path, before.path);
  assert.strictEqual(m.folder, 2);
  assert.deepStrictEqual(plain(p.folders), s.folders);
  assert.deepStrictEqual(plain(p.tracks), s.tracks);
  assert.deepStrictEqual(plain([p.settings, p.markers, p.markIn, p.markOut]), [s.project, [1.5], 1, null]);
  assert.deepStrictEqual([p.playhead, p.zoom, p.nextId, p.nextLink, p.lost], [2, 80, 8, 4, 0]);
});

test('look files that clips use travel with the project', () => {
  const s = sample();
  const lut = { id: 'a-2x1x1', name: 'Film', size: [2, 1, 1], text: 'A'.repeat(16) };
  s.luts = new Map([
    [lut.id, lut],
    ['b', { ...lut, id: 'b' }],
  ]);
  s.tl.clips[0].effects = [{ id: 5, type: 'lut', on: true, params: { look: lut.id } }];
  const data = plain(packProject(s));
  assert.deepStrictEqual(data.luts, [lut], 'only the one in use');
  assert.deepStrictEqual(plain(unpackProject(data, known).luts), [lut]);
  assert.deepStrictEqual(plain(unpackProject({ ...data, luts: [{ ...lut, text: 'short' }] }, known).luts), []);
  assert.deepStrictEqual(plain(unpackProject(packed(), known).luts), []);
  assert.ok(!projectWork(data).includes(lut.text), 'and is not compared every second');
});

test('outlines that clips use travel with the project', () => {
  const s = sample();
  const reel = { id: 'r1', first: 0, count: 2, rate: [30, 1], shape: [16, 9], picked: [0], parts: { 0: 'AAAA' } };
  s.reels = new Map([
    ['r1', reel],
    ['r2', { ...reel, id: 'r2' }],
  ]);
  s.tl.clips[0].effects = [{ id: 5, type: 'isolate', on: true, params: { reel: 'r1' } }];
  const data = plain(packProject(s));
  assert.deepStrictEqual(data.reels, [reel], 'only the one in use');
  assert.deepStrictEqual(plain(unpackProject(data, known).reels), [reel]);
  assert.deepStrictEqual(plain(unpackProject({ ...data, reels: [{ ...reel, count: 0 }] }, known).reels), []);
  assert.ok(!projectWork(data).includes('AAAA'), 'and is not compared every second');
});

test('waveforms and thumbnails stay out of the file', () => {
  assert.deepStrictEqual(
    Object.keys(packed().media[0]).filter((k) => ['peaks', 'thumb'].includes(k)),
    [],
  );
});

test('only real work counts as a change', () => {
  const s = sample();
  const saved = projectWork(packProject(s));
  s.tl.playhead = 4;
  s.folders[0].open = false;
  s.media[0].info = { duration: 9.01 };
  assert.strictEqual(projectWork(packProject(s)), saved);
  s.tracks[0].mute = false;
  assert.notStrictEqual(projectWork(packProject(s)), saved);
});

test('a clip whose media left the bin is still saved', () => {
  const s = sample();
  s.media = [];
  assert.strictEqual(unpackProject(plain(packProject(s)), known).clips.length, 1);
});

test('effects this app does not know are kept for later', () => {
  const s = sample();
  s.tl.clips[0].effects.push({ id: 5, type: 'hologram', on: true, params: {} });
  const p = unpackProject(plain(packProject(s)), known);
  assert.deepStrictEqual(plain(p.clips[0].effects.map((e) => e.type)), ['blur']);
  const again = packProject({ ...s, media: p.media, tl: { ...s.tl, clips: p.clips } });
  assert.deepStrictEqual(plain(again.clips[0].effects.map((e) => e.type)), ['blur', 'hologram']);
});

test('damaged parts are left out, and the rest opens', () => {
  const data = packed();
  data.clips.push(
    { ...data.clips[0], id: 8, media: 5 },
    { ...data.clips[0], id: 9, out: 'x' },
    { ...data.clips[0] },
    null,
  );
  data.folders[0].parent = 2; // each inside the other
  data.media.unshift('nonsense');
  data.clips[0].media = 1;
  const p = unpackProject(data, known);
  assert.deepStrictEqual([p.clips.length, p.lost, p.media.length], [1, 3, 1]);
  assert.ok(p.folders.some((f) => f.parent === null));
});

test('other files and newer projects say why they do not open', () => {
  assert.throws(() => unpackProject({ hello: 1 }, known), /isn't a WaveCut Pro project/);
  assert.throws(() => unpackProject({ ...packed(), format: PROJECT_FORMAT + 1 }, known), /newer version/);
  assert.throws(() => unpackProject({ ...packed(), tracks: [] }, known), /damaged/);
});

test('a project folder can move with its media, and lost files are marked', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-project-'));
  const old = path.join(dir, 'old');
  fs.mkdirSync(path.join(old, 'clips'), { recursive: true });
  const clip = path.join(old, 'clips', 'a.mp4');
  fs.writeFileSync(clip, '');
  const file = path.join(old, 'Film.wavecut');
  disk.writeProject(file, {
    media: [{ path: clip }, { path: path.join(old, 'gone.mp4') }, { path: 'http://x/y.mp4' }],
  });
  assert.deepStrictEqual(fs.readdirSync(old).sort(), ['Film.wavecut', 'clips'], 'no half-written file is left');
  fs.renameSync(old, path.join(dir, 'new'));
  const { media } = disk.readProject(path.join(dir, 'new', 'Film.wavecut'));
  assert.deepStrictEqual(media[0], { path: path.join(dir, 'new', 'clips', 'a.mp4'), missing: false });
  assert.deepStrictEqual(
    media.slice(1).map((m) => m.missing),
    [true, true],
  );
  assert.throws(() => disk.readProject(file), /no longer there/);
  const moved = path.join(dir, 'new', 'Film.wavecut');
  fs.writeFileSync(moved, '{ half');
  assert.throws(() => disk.readProject(moved), /damaged/);
  fs.rmSync(dir, { recursive: true });
});

test('names and command lines', () => {
  assert.strictEqual(disk.projectName(path.join('a', 'My film.WAVECUT')), 'My film');
  assert.strictEqual(
    disk.projectIn(['app.exe', '--flag', 'b.wavecut'], path.resolve('/x')),
    path.resolve('/x/b.wavecut'),
  );
  assert.strictEqual(disk.projectIn(['app.exe'], '/x'), null);
});

test('a song keeps its tempo, and only one set by hand counts as work', () => {
  const s = sample();
  const pack = (beat) => plain(packProject({ ...s, media: [Object.assign(s.media[0], { beat })] }));
  const found = pack({ bpm: 128, first: 0.4, sure: 0.8 });
  assert.deepStrictEqual(plain(unpackProject(found, known).media[0].beat), { bpm: 128, first: 0.4, sure: 0.8 });
  assert.strictEqual(projectWork(found), projectWork(pack(null)));
  const mine = pack({ bpm: 64, first: 0.4, sure: 0.8, mine: true });
  assert.strictEqual(unpackProject(mine, known).media[0].beat.mine, true);
  assert.notStrictEqual(projectWork(mine), projectWork(found));
  assert.strictEqual(unpackProject(pack({ bpm: 'fast' }), known).media[0].beat, null);
});

test('text and shapes are saved without a file, and older apps are told', () => {
  const s = sample();
  assert.strictEqual(packed().format, 1, 'a project without them still opens in older apps');
  const effects = [{ id: 9, type: 'text', on: true, params: { words: 'Hello' } }];
  s.tl.clips.push({ ...s.tl.clips[0], id: 8, m: MADE_MEDIA, start: 0, in: 0, out: 5, link: null, effects });
  const data = plain(packProject(s));
  assert.deepStrictEqual([data.format, data.media.length, data.clips[1].media], [2, 1, null]);
  const p = unpackProject(data, known);
  assert.ok(isMade(p.clips[1]));
  assert.strictEqual(p.clips[1].effects[0].params.words, 'Hello');
  data.clips[1].effects = [];
  assert.strictEqual(unpackProject(data, known).lost, 1, 'one that says nothing about what it is goes');
});

test('a clip keeps its ramp and its way round, but not broken ones', () => {
  const [work, ramp] = [sample(), [0.5, 3].map((v, t) => ({ t, v }))];
  Object.assign(work.tl.clips[0], { ramp, back: true });
  const data = plain(packProject(work));
  const read = () => ['ramp', 'back'].map((key) => plain(unpackProject(data, known).clips[0])[key]);
  assert.deepStrictEqual([data.format, ...read()], [5, ramp, true]);
  Object.assign(data.clips[0], { ramp: ramp.toReversed(), back: 1 });
  assert.deepStrictEqual(read(), [undefined, undefined]);
});

test('a clip keeps its speed, but not one that makes no sense', () => {
  const work = sample();
  const speedOf = (speed) => {
    work.tl.clips[0].speed = speed;
    return unpackProject(plain(packProject(work)), known).clips[0].speed;
  };
  work.tl.clips[0].speed = 2;
  assert.strictEqual(packProject(work).format, 3, 'older apps say they cannot open it');
  assert.deepStrictEqual([0.5, 10, 0, -2, 1000, 'fast', null].map(speedOf), [
    ...[0.5, 10],
    ...[undefined, undefined, undefined, undefined, undefined],
  ]);
});

test("a caption's word times are saved, and ones that make no sense are left out", () => {
  const s = sample();
  const effects = [{ id: 9, type: 'text', on: true, params: { words: 'Hi you' } }];
  const caption = { said: [['Hi', 0.2], ['you', null], 'x'], own: true };
  s.tl.clips = [{ ...s.tl.clips[0], m: MADE_MEDIA, link: null, effects, caption }];
  const opened = () => plain(unpackProject(plain(packProject(s)), known).clips[0].caption);
  assert.deepStrictEqual(opened(), { said: [['Hi', 0.2]], own: true });
  s.tl.clips[0].caption = 7;
  assert.deepStrictEqual(opened(), { said: [] });
});

test('projects saved before the name became one word still open', () => {
  const data = packed();
  data.app = 'Wave Cut Pro';
  assert.doesNotThrow(() => unpackProject(data, known));
});

// ---------- Several sequences ----------

function twoSequences() {
  const s = sample();
  const more = { settings: s.project, tracks: s.tracks };
  const inner = makeSequence(4, 'Intro', { ...more, folder: 2 });
  const outer = makeSequence(9, 'Film', { ...more, open: false });
  Object.assign(inner.work, s.tl);
  const placed = { ...s.tl.clips[0], m: inner, effects: [] };
  Object.assign(outer.work, s.tl, { clips: [placed], markers: [], playhead: 7 });
  return { sequences: [inner, outer], now: outer, media: s.media, folders: s.folders };
}

test('several sequences come back, one placed in the other', () => {
  const data = plain(w.packProject(twoSequences()));
  assert.deepStrictEqual([data.format, data.media.length, data.now], [4, 1, 9]);
  const p = w.unpackProject(data, known);
  const [inner, outer] = p.sequences;
  assert.strictEqual(p.now, outer);
  assert.strictEqual(outer.work.clips[0].m, inner, 'the clip shows the very sequence');
  assert.strictEqual(inner.work.clips[0].m, p.media[0]);
  assert.deepStrictEqual([inner.name, inner.folder, inner.open], ['Intro', 2, true]);
  assert.deepStrictEqual([outer.name, outer.folder, outer.open], ['Film', null, false]);
  assert.deepStrictEqual([outer.work.playhead, plain(inner.work.markers), p.lost], [7, [1.5], 0]);
  assert.deepStrictEqual(plain(w.packProject({ ...p, now: p.now })), data);
});

test('which tab is open is not work, but a name is', () => {
  const s = twoSequences();
  const saved = projectWork(w.packProject(s));
  s.now = s.sequences[0];
  s.sequences[1].open = true;
  assert.strictEqual(projectWork(w.packProject(s)), saved);
  s.sequences[1].name = 'Trailer';
  assert.notStrictEqual(projectWork(w.packProject(s)), saved);
});

test('sequences that hold each other, or one that is gone, do not stop a project opening', () => {
  const data = plain(w.packProject(twoSequences()));
  data.sequences[0].clips.push({ ...data.sequences[1].clips[0], id: 50, sequence: 9 });
  data.sequences[1].clips.push({ ...data.sequences[1].clips[0], id: 51, sequence: 77 });
  const p = w.unpackProject(data, known);
  const [inner, outer] = p.sequences;
  assert.strictEqual(inner.work.clips.length, 1, 'the one that closed the circle went');
  assert.strictEqual(outer.work.clips.length, 1);
  assert.strictEqual(p.lost, 1);
});
