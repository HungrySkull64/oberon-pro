'use strict';
// What the mixer adds to project files (src/app/project/project-file.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const w = load(
  [
    ...['timeline/tracks.js', 'timeline/timeline.js', 'timeline/speed.js', 'color/curve.js', 'color/lut.js'],
    ...['export/plan.js', 'project/settings.js', 'mixer/strips.js', 'sequences/sequences.js', 'shapes/made.js'],
    ...[
      'subject/reel.js',
      'areas/loops.js',
      'project/effect-values.js',
      'project/nesting.js',
      'project/project-file.js',
      'style-kit/kit.js',
    ],
  ],
  ['packProject', 'unpackProject', 'makeSequence'],
  { project: { fps: 30 } },
);
const known = { effect: (t) => t === 'echo', fitting: (e) => e, layer: () => false, transition: () => false };
const echo = { id: 1, type: 'echo', on: true, params: { mix: 1 } };
const later = { ...echo, type: 'from-later' };

function pack(track, settings) {
  const s = w.makeSequence(1, 'One', { tracks: [{ id: 'A1', kind: 'audio', ...track }] });
  Object.assign(s.settings, settings);
  return plain(w.packProject({ sequences: [s], now: s, media: [], folders: [] }));
}
const unpack = (data) => w.unpackProject(data, known).sequences[0];

test('strips come back, and effects from a newer app are kept for it', () => {
  const strip = { level: -6, pan: 20, effects: [echo], duck: { under: 'A2', by: 9, back: 300 } };
  const data = pack(strip, { effects: [echo, later] });
  assert.strictEqual(data.format, 5);
  const s = unpack(data);
  assert.deepStrictEqual(plain(s.tracks[0]), { id: 'A1', kind: 'audio', ...strip, unknownEffects: [] });
  assert.deepStrictEqual(plain(s.settings.effects), [echo]);
  const again = pack(s.tracks[0], s.settings);
  assert.deepStrictEqual(again.shape.effects, [echo, later]);
  assert.deepStrictEqual(again.tracks, data.tracks);
});

test('what makes no sense is left out', () => {
  const data = pack({ level: 'loud', pan: 900, effects: 7, duck: { under: 3 } }, { effects: null });
  const s = unpack(data);
  assert.deepStrictEqual(plain(s.tracks[0]), {
    ...{ id: 'A1', kind: 'audio', pan: 100, effects: [], unknownEffects: [] },
  });
  assert.deepStrictEqual(plain(s.settings.effects), []);
});

test('without anything on the mixer, older apps can still open it', () => {
  assert.strictEqual(pack({}, {}).format, 1);
  assert.strictEqual(pack({ level: 0, pan: 0, effects: [], duck: null }, {}).format, 1);
});
