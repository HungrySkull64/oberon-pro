'use strict';
// Sound effects that keep moving. They run in the engine (motion.rs and filters.rs in
// engine/core/src/sound/). How these are written: catalog.js and engine-steps.js.

const SOUND_MOTION_EFFECTS = [
  {
    type: 'sweep',
    kind: 'audio',
    name: 'Filter Sweep',
    about: 'One strong filter, made for keyframes and build-ups',
    demo: { freq: 300 },
    params: [
      pick('kind', 'Keeps', 'lowpass', [
        ['lowpass', 'What is below'],
        ['highpass', 'What is above'],
      ]),
      num('freq', 'Frequency', 1200, [30, 18000], 'Hz', { step: 10 }),
      num('peak', 'Resonance', 30, [0, 100], '%'),
    ],
    filters: (p) => [
      [p.kind, p.freq, 0.7 + (p.peak / 100) ** 2 * 9],
      [p.kind, p.freq, 0.7],
    ],
    points: [{ x: 'freq', y: 'peak' }],
  },

  {
    type: 'wah',
    kind: 'audio',
    name: 'Wah',
    about: 'A filter that opens and closes, by itself or with the sound',
    demo: { low: 100, high: 6000 },
    params: [
      pick('kind', 'Follows', 'sound', [
        ['sound', 'How loud it is'],
        ['time', 'A steady swing'],
      ]),
      num('low', 'Closed at', 300, [60, 4000], 'Hz', { step: 1 }),
      num('high', 'Open at', 2600, [200, 12000], 'Hz', { step: 1 }),
      num('speed', 'Speed', 2, [0.05, 12], 'Hz'),
      num('peak', 'Sharpness', 55, [0, 100], '%'),
      num('mix', 'Mix', 90, [0, 100], '%'),
    ],
  },

  {
    type: 'chorus',
    kind: 'audio',
    name: 'Chorus',
    about: 'One voice becomes several; short times give a jet-like swirl',
    params: [
      num('rate', 'Speed', 0.8, [0.02, 10], 'Hz', { step: 0.01 }),
      num('depth', 'Depth', 40, [0, 100], '%'),
      num('time', 'Time', 14, [1, 40], 'ms'),
      num('repeat', 'Feedback', 0, [0, 92], '%'),
      num('mix', 'Mix', 50, [0, 100], '%'),
    ],
  },

  {
    type: 'phaser',
    kind: 'audio',
    name: 'Phaser',
    about: 'A soft swirl that passes through the sound',
    demo: { speed: 6, depth: 100, back: 85 },
    params: [
      num('speed', 'Speed', 0.4, [0.02, 10], 'Hz', { step: 0.01 }),
      num('depth', 'Depth', 70, [0, 100], '%'),
      num('stages', 'Notches', 3, [1, 6], '', { whole: true, step: 0.05 }),
      num('back', 'Feedback', 45, [0, 95], '%'),
      num('mix', 'Mix', 50, [0, 100], '%'),
    ],
  },

  {
    type: 'tremble',
    kind: 'audio',
    name: 'Tremble',
    about: 'Quick swells in loudness, together or from ear to ear',
    demo: { speed: 9, depth: 95 },
    params: [
      num('speed', 'Speed', 5, [0.1, 30], 'Hz', { step: 0.1 }),
      num('depth', 'Depth', 65, [0, 100], '%'),
      num('hard', 'Hardness', 0, [0, 100], '%'),
      num('apart', 'Ear to ear', 0, [0, 100], '%'),
    ],
  },

  {
    type: 'wobble',
    kind: 'audio',
    name: 'Tape Wobble',
    about: 'Pitch that drifts and flutters like a worn cassette',
    demo: { drift: 100, flutter: 100 },
    params: [
      num('drift', 'Drift', 45, [0, 100], '%'),
      num('driftSpeed', 'Drift speed', 0.7, [0.05, 4], 'Hz'),
      num('flutter', 'Flutter', 25, [0, 100], '%'),
      num('flutterSpeed', 'Flutter speed', 7, [3, 20], 'Hz'),
      num('dull', 'Worn', 30, [0, 100], '%'),
    ],
  },

  {
    type: 'orbit',
    kind: 'audio',
    name: 'Orbit',
    about: 'Circles around your head. Best on headphones',
    demo: { speed: 1.2, width: 100 },
    params: [
      num('speed', 'Speed', 0.12, [0.01, 4], 'Hz', { step: 0.01 }),
      num('width', 'Size', 85, [0, 100], '%'),
      num('behind', 'Behind you', 50, [0, 100], '%'),
      num('room', 'Room', 20, [0, 100], '%'),
      pick('way', 'Goes', '1', [
        ['1', 'Clockwise'],
        ['-1', 'Counterclockwise'],
      ]),
    ],
  },
];
