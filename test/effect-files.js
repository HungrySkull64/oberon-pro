'use strict';
// The scripts that make up the effects (src/app/fx/), in load order, for tests.
const files = [
  'timeline/tracks.js',
  'timeline/timeline.js',
  ...[
    'params',
    'glsl',
    'sound',
    'sound-parts',
    'spectrum',
    'spectrum-clean',
    'mend',
    'sound-check',
    ...[
      'frame',
      'backdrop',
      'color',
      'blur',
      'distort',
      'tiles',
      'texture',
      'drawn',
      'originals',
      'gradient',
      'sound-repair',
      'sound-rescue',
      'sound-level',
      'sound-tone',
      'sound-voice',
      'sound-space',
      'sound-motion',
      'sound-rhythm',
      'sound-originals',
    ].map((f) => `effects/${f}`),
    'sound-groups',
    'catalog',
    'transitions',
    'clip-effects',
    'keys',
  ].map((f) => `fx/${f}.js`),
];

module.exports = files;
