'use strict';
// Sound effects made for voices, though they work on anything. They run in the engine
// (voice.rs, synth.rs and level.rs in engine/core/src/sound/). How these are written:
// catalog.js and engine-steps.js.

const SOUND_VOICE_EFFECTS = [
  {
    type: 'pitch',
    kind: 'audio',
    name: 'Pitch',
    about: 'Higher or lower without changing speed',
    demo: { shift: 7 },
    params: [
      num('shift', 'Shift', 4, [-24, 24], 'st'),
      num('fine', 'Fine', 0, [-100, 100], 'ct'),
      num('smooth', 'Smoothness', 50, [0, 100], '%'),
      num('mix', 'Mix', 100, [0, 100], '%'),
    ],
  },

  {
    type: 'harmony',
    kind: 'audio',
    name: 'Harmony',
    about: 'Two extra voices singing along',
    demo: { one: 12, two: -12, level: 100 },
    params: [
      num('one', 'First voice', 4, [-24, 24], 'st', { whole: true }),
      num('two', 'Second voice', 7, [-24, 24], 'st', { whole: true }),
      num('level', 'Voices', 60, [0, 100], '%'),
      num('dry', 'Original', 100, [0, 100], '%'),
      num('spread', 'Apart', 60, [0, 100], '%'),
    ],
  },

  {
    type: 'talk',
    kind: 'audio',
    name: 'Talking Box',
    about: 'Makes anything say "ah, eh, ee, oh, oo"',
    demo: { vowel: 40, amount: 100 },
    params: [
      num('vowel', 'Vowel', 0, [0, 100], '%'),
      num('move', 'Moves', 60, [0, 100], '%'),
      num('speed', 'Speed', 1.2, [0.05, 12], 'Hz'),
      num('sharp', 'Sharpness', 50, [0, 100], '%'),
      num('amount', 'Mix', 90, [0, 100], '%'),
    ],
  },

  {
    type: 'synthvoice',
    kind: 'audio',
    name: 'Voice Synth',
    about: 'Speaks through a synthesizer: robots, choirs and whispers',
    params: [
      pick('voice', 'Voice', 'saw', [
        ['saw', 'Synth'],
        ['chord', 'Synth chord'],
        ['whisper', 'Whisper'],
      ]),
      num('note', 'Note', 110, [40, 880], 'Hz', { step: 1 }),
      num('crisp', 'Crispness', 50, [0, 100], '%'),
      num('mix', 'Mix', 100, [0, 100], '%'),
    ],
  },

  {
    type: 'ring',
    kind: 'audio',
    name: 'Robot',
    about: 'Metallic voices, from gentle wobble to alien',
    params: [num('freq', 'Tone', 80, [1, 2000], 'Hz', { step: 1 }), num('mix', 'Mix', 70, [0, 100], '%')],
  },

  {
    type: 'deess',
    kind: 'audio',
    name: 'Soft S',
    about: 'Tames sharp s and t sounds',
    demo: { amount: 100, from: -50 },
    params: [
      num('amount', 'Amount', 60, [0, 100], '%'),
      num('from', 'Starts at', -32, [-60, 0], 'dB'),
      num('freq', 'Above', 5500, [2000, 12000], 'Hz', { step: 10 }),
    ],
  },

  {
    type: 'middle',
    kind: 'audio',
    name: 'Vocal Cut',
    about: 'Turns the singer down in a stereo song, or keeps mostly the singer',
    demo: { keep: 'middle' },
    params: [
      pick('keep', 'Keep', 'sides', [
        ['sides', 'The music'],
        ['middle', 'The voice'],
      ]),
      num('amount', 'Amount', 100, [0, 100], '%'),
      num('bass', 'Leave bass below', 160, [20, 600], 'Hz', { step: 1 }),
    ],
  },

  {
    type: 'phone',
    kind: 'audio',
    name: 'Phone Call',
    about: 'Thin, crunchy phone speaker',
    params: [num('mix', 'Amount', 100, [0, 100], '%')],
  },

  {
    type: 'speaker',
    kind: 'audio',
    name: 'Speaker',
    about: 'Heard through a radio, megaphone, walkie-talkie and more',
    demo: { kind: 'walkie' },
    params: [
      pick('kind', 'Through a', 'radio', [
        ['radio', 'Radio'],
        ['megaphone', 'Megaphone'],
        ['walkie', 'Walkie-talkie'],
        ['laptop', 'Laptop'],
        ['tannoy', 'Station speaker'],
      ]),
      num('push', 'Pushed', 50, [0, 100], '%'),
      num('noise', 'Hiss', 50, [0, 200], '%'),
      num('mix', 'Mix', 100, [0, 100], '%'),
    ],
  },
];
