'use strict';
// Sound effects that follow a beat or play with time. They run in the engine
// (engine/core/src/sound/rhythm.rs). How these are written: catalog.js and engine-steps.js.

const SOUND_RHYTHM_EFFECTS = [
  {
    type: 'pump',
    kind: 'audio',
    name: 'Pump',
    about: 'Ducks on every beat and swells back, like dance music',
    demo: { bpm: 300, depth: 100 },
    params: [
      bpmControl(),
      pick('part', 'Ducks every', '1', BEAT_PARTS),
      num('depth', 'Depth', 75, [0, 100], '%'),
      num('length', 'Comes back in', 70, [5, 100], '%'),
      num('curve', 'Curve', 50, [0, 100], '%'),
      beatStart(),
    ],
  },

  {
    type: 'chop',
    kind: 'audio',
    name: 'Chop',
    about: 'Cuts sound on and off in time with a beat',
    demo: { bpm: 480 },
    params: [
      num('bpm', 'Beats a minute', 120, [30, 600], '', { step: 0.5 }),
      pick('part', 'Cuts every', '4', [
        ['1', 'Beat'],
        ['2', 'Half beat'],
        ['4', 'Quarter beat'],
        ['8', 'Eighth of a beat'],
      ]),
      num('open', 'Open for', 50, [1, 100], '%'),
      num('depth', 'Depth', 100, [0, 100], '%'),
      num('start', 'Start', 0, [0, 100], '%'),
    ],
  },

  {
    type: 'stutter',
    kind: 'audio',
    name: 'Stutter',
    about: 'Catches a slice and repeats it',
    demo: { bpm: 200, times: 4 },
    params: [
      bpmControl(),
      pick('part', 'Slice', '4', BEAT_PARTS.slice(2)),
      num('times', 'Plays it', 4, [2, 16], 'times', { whole: true, step: 0.1 }),
      num('fade', 'Fades', 0, [0, 100], '%'),
      num('mix', 'Mix', 100, [0, 100], '%'),
      beatStart(),
    ],
  },

  {
    type: 'backwards',
    kind: 'audio',
    name: 'Backwards Bits',
    about: 'Plays the sound in short pieces, each one backwards',
    demo: { length: 250 },
    params: [num('length', 'Piece', 300, [40, 2000], 'ms'), num('mix', 'Mix', 100, [0, 100], '%')],
  },

  {
    type: 'tapestop',
    kind: 'audio',
    name: 'Tape Stop',
    about: 'Winds down like a record being stopped. Drag its curve to change when and how fast',
    demo: { speed: 55 },
    added: {
      speed: [
        [0, 100],
        [1.2, 0],
      ],
    }, // keyframes it comes with: seconds after the playhead, value
    params: [num('speed', 'Speed', 100, [0, 100], '%')],
  },
];
