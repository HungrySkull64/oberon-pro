'use strict';
// Projects with several sequences (src/app/project/project-file.js).
const test = require('node:test');
const assert = require('node:assert');
const { plain } = require('./window-script');
const { w, known, sample } = require('./project-sample');

const { projectWork, makeSequence } = w;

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

// `count` sequences that each have the next one in them `times` times.
function nested(count, times) {
  const data = plain(w.packProject(twoSequences()));
  const [inner, outer] = data.sequences;
  const holding = (id) => Array.from({ length: times }, (_, i) => ({ ...outer.clips[0], id: i + 1, sequence: id }));
  data.sequences = Array.from({ length: count }, (_, i) => ({ ...outer, id: i + 1, clips: holding(i + 2) }));
  data.sequences.push({ ...inner, id: count + 1 });
  return data;
}

test('sequences placed in each other over and over do not hang the app', () => {
  assert.strictEqual(w.unpackProject(nested(8, 3), known).lost, 0, 'what people make stays');
  const started = Date.now();
  const doubled = w.unpackProject(nested(60, 2), known);
  assert.ok(Date.now() - started < 5000);
  const placed = (s) => s.work.clips.reduce((n, c) => n + 1 + (c.m.kind === 'sequence' ? placed(c.m) : 0), 0);
  assert.ok(placed(doubled.sequences[0]) <= 1e5);
  const deep = (s) => 1 + Math.max(0, ...s.work.clips.map((c) => (c.m.kind === 'sequence' ? deep(c.m) : 0)));
  assert.ok(Math.max(...w.unpackProject(nested(60, 1), known).sequences.map(deep)) <= 33);
});
