'use strict';
// A project with a bit of everything, and the code that packs it, for tests.
const { load } = require('./window-script');

const w = load(
  [
    'timeline/tracks.js',
    'timeline/timeline.js',
    'timeline/speed.js',
    'color/curve.js',
    'color/lut.js',
    'export/plan.js',
    'project/settings.js',
    'mixer/strips.js',
    'sequences/sequences.js',
    'shapes/made.js',
    'subject/reel.js',
    'areas/loops.js',
    'project/effect-values.js',
    'project/nesting.js',
    'project/project-file.js',
    'style-kit/kit.js',
  ],
  ['packProject', 'unpackProject', 'projectWork', 'PROJECT_FORMAT', 'MADE_MEDIA', 'isMade', 'makeSequence'],
  { project: {} },
);
const { makeSequence } = w;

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
  fitting: (e) => e, // test/effect-values.test.js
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
    project: {
      ...{
        preset: '9:16',
        w: 1080,
        h: 1920,
        rate: '30/1',
        fps: 30,
        volume: -3,
        mono: true,
        kit: null,
        soundRate: 44100,
      },
      ...{ effects: [], unknownEffects: [] }, // on the whole mix (project-mixer.test.js)
    },
    tl,
    media: [m],
    folders,
    tracks,
  };
}

module.exports = { w, known, sample, packProject, unpackProject };
