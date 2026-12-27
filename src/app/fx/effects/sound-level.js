'use strict';
// Sound effects for loudness and sides. They run in the engine (volume.rs and level.rs in
// engine/core/src/sound/). How these are written: catalog.js and engine-steps.js.

const SOUND_LEVEL_EFFECTS = [
  {
    type: 'volume',
    kind: 'audio',
    name: 'Volume',
    about: 'Louder or quieter',
    demo: { level: -9 },
    single: true,
    params: [num('level', 'Level', 0, [-60, 15], 'dB', { step: 0.1 })],
  },

  {
    type: 'pan',
    kind: 'audio',
    name: 'Pan',
    about: 'Left or right',
    demo: { pos: -75 },
    params: [num('pos', 'Position', 0, [-100, 100])],
  },

  {
    type: 'leveler',
    kind: 'audio',
    name: 'Leveler',
    about: 'Evens out loud and quiet, good on voices',
    params: [
      num('threshold', 'Starts at', -24, [-60, 0], 'dB'),
      num('ratio', 'Strength', 4, [1, 20], ':1'),
      num('attack', 'Attack', 8, [0.1, 100], 'ms'),
      num('release', 'Release', 160, [10, 1000], 'ms'),
      num('gain', 'Boost', 4, [0, 24], 'dB'),
    ],
  },

  {
    type: 'limiter',
    kind: 'audio',
    name: 'Loud',
    about: 'As loud as you like without ever clipping',
    demo: { boost: 14 },
    delay: LIMITER_DELAY,
    params: [
      num('boost', 'Boost', 8, [0, 30], 'dB'),
      num('top', 'Never above', -1, [-24, 0], 'dB'),
      num('release', 'Release', 120, [10, 1000], 'ms'),
    ],
  },

  {
    type: 'gate',
    kind: 'audio',
    name: 'Quiet Gaps',
    about: 'Silences room noise between words',
    demo: { threshold: -14, release: 30 },
    params: [num('threshold', 'Below', -42, [-80, 0], 'dB'), num('release', 'Fade', 180, [10, 1000], 'ms')],
  },
];
