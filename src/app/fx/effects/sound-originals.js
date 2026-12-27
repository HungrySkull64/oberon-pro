'use strict';
// Sound effects of our own. They run in the engine (engine/core/src/sound/originals.rs).
// How these are written: catalog.js and engine-steps.js.

const SOUND_ORIGINAL_EFFECTS = [
  {
    type: 'submerge',
    kind: 'audio',
    name: 'Submerge',
    about: 'Sound from below the surface',
    params: [num('depth', 'Depth', 65, [0, 100], '%'), num('sway', 'Sway', 40, [0, 100], '%')],
  },

  {
    type: 'tide',
    kind: 'audio',
    name: 'Tide',
    about: 'Sound rolls in and out, side to side',
    demo: { amount: 100, speed: 1.2 },
    params: [num('amount', 'Amount', 60, [0, 100], '%'), num('speed', 'Speed', 0.25, [0.02, 4], 'Hz')],
  },

  {
    type: 'whirlpool',
    kind: 'audio',
    name: 'Whirlpool',
    about: 'Echoes that spin around you and climb or sink with every turn',
    demo: { time: 90, repeat: 85, mix: 80 },
    params: [
      num('time', 'Turn', 240, [40, 1200], 'ms'),
      num('repeat', 'Pull', 65, [0, 95], '%'),
      num('climb', 'Climbs', -2, [-12, 12], 'st'),
      num('spin', 'Spin', 80, [0, 100], '%'),
      num('mix', 'Mix', 50, [0, 100], '%'),
    ],
  },

  {
    type: 'siren',
    kind: 'audio',
    name: 'Siren Song',
    about: 'A huge reverb that sings back an octave higher',
    demo: { sing: 90, mix: 90 },
    params: [
      num('size', 'Size', 85, [0, 100], '%'),
      num('sing', 'Sings', 50, [0, 100], '%'),
      num('shift', 'Sings at', 12, [-12, 24], 'st', { whole: true }),
      num('soft', 'Softness', 35, [0, 100], '%'),
      num('mix', 'Mix', 45, [0, 100], '%'),
    ],
  },

  {
    type: 'shoreline',
    kind: 'audio',
    name: 'Shoreline',
    about: 'Waves break over the sound and pull it back out',
    demo: { waves: 90, speed: 2.5, pull: 90 },
    params: [
      num('waves', 'Waves', 45, [0, 100], '%'),
      num('speed', 'Speed', 0.14, [0.02, 4], 'Hz', { step: 0.01 }),
      num('pull', 'Pulls sound', 50, [0, 100], '%'),
      num('bright', 'Spray', 50, [0, 100], '%'),
    ],
  },
];
