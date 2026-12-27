'use strict';
// Sound effects for space. They run in the engine (engine/core/src/sound/space.rs). How
// these are written: catalog.js and engine-steps.js.

const SOUND_SPACE_EFFECTS = [
  {
    type: 'echo',
    kind: 'audio',
    name: 'Echo',
    about: 'Repeats that fade away',
    params: [
      num('time', 'Time', 320, [20, 1500], 'ms'),
      num('repeat', 'Repeats', 40, [0, 95], '%'),
      num('mix', 'Mix', 35, [0, 100], '%'),
    ],
  },

  {
    type: 'bounce',
    kind: 'audio',
    name: 'Bouncing Echo',
    about: 'Echoes that jump from ear to ear and get duller',
    demo: { time: 120, repeat: 75, mix: 80 },
    params: [
      num('time', 'Time', 280, [20, 1500], 'ms'),
      num('repeat', 'Repeats', 50, [0, 95], '%'),
      num('width', 'Side to side', 100, [0, 100], '%'),
      num('dull', 'Gets duller', 40, [0, 100], '%'),
      num('mix', 'Mix', 45, [0, 100], '%'),
    ],
  },

  {
    type: 'room',
    kind: 'audio',
    name: 'Room',
    about: 'Reverb, from a small room to a cathedral',
    params: [
      num('size', 'Size', 60, [0, 100], '%'),
      num('damp', 'Softness', 45, [0, 100], '%'),
      num('mix', 'Mix', 30, [0, 100], '%'),
    ],
  },

  {
    type: 'nextroom',
    kind: 'audio',
    name: 'Next Room',
    about: 'Heard through a wall. Keyframe the door to walk in',
    demo: { door: 25 },
    params: [
      num('door', 'Door open', 10, [0, 100], '%'),
      num('wall', 'Wall', 60, [0, 100], '%'),
      num('room', 'Room', 35, [0, 100], '%'),
    ],
  },

  {
    type: 'width',
    kind: 'audio',
    name: 'Width',
    about: 'From mono to extra wide',
    params: [
      num('width', 'Width', 150, [0, 300], '%'),
      pick('swap', 'Sides', 'keep', [
        ['keep', 'As they are'],
        ['swap', 'Swapped'],
      ]),
    ],
  },
];
