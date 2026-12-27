'use strict';
// Sound effects that mend a bad recording. Each does one thing; `rescue`, in
// sound-rescue.js, does most of it at once. They run in the engine
// (engine/core/src/sound/repair.rs). `tune` sets one up for a clip from what was heard in
// it (tune.js). How these are written: catalog.js and engine-steps.js.

const hearParam = (rest) =>
  pick('hear', 'Hear', 'clean', [
    ['clean', 'The result'],
    ['taken', rest],
  ]);
// What the noise sounds like, if the clip was listened to.
const profileList = ({ profile }) => (Array.isArray(profile) ? { profile: Float64Array.from(profile) } : {});

const HUM_TIMES = 16; // the most multiples of the hum that are taken out

const SOUND_REPAIR_EFFECTS = [
  {
    type: 'denoise',
    kind: 'audio',
    name: 'Noise Remover',
    about: 'Takes out steady noise: air conditioning, traffic, hiss, a laptop fan',
    words: 'background hiss fan outdoor outside street reduction clean',
    demo: { amount: 30 },
    delay: SPECTRUM,
    params: [
      num('amount', 'Take out', 20, [0, 50], 'dB', { step: 0.5 }),
      num('extra', 'Counts as noise', 2, [-10, 20], 'dB', { step: 0.5 }),
      num('smooth', 'Smoothness', 60, [0, 100], '%'),
      hearParam('Only the noise'),
      num('low', 'More in the lows', 0, [-15, 15], 'dB', { fold: 'By pitch', step: 0.5 }),
      num('mid', 'More in the middle', 0, [-15, 15], 'dB', { fold: 'By pitch', step: 0.5 }),
      num('high', 'More in the highs', 0, [-15, 15], 'dB', { fold: 'By pitch', step: 0.5 }),
    ],
    tune: ({ noise, quiet, voice }) => {
      const { profile, take } = noiseToTake(noise, voice - quiet);
      return { profile, amount: take };
    },
    lists: profileList,
  },

  {
    type: 'wind',
    kind: 'audio',
    name: 'Wind Remover',
    about: 'Takes out wind, handling bumps, rumble and popping p sounds',
    words: 'outdoor outside gust rumble pop plosive low cut',
    demo: { amount: 100, reach: 1200 },
    delay: SPECTRUM,
    params: [
      num('amount', 'Take out', 60, [0, 100], '%'),
      num('reach', 'Comes up to', 500, [120, 2000], 'Hz', { step: 1 }),
      num('cut', 'Nothing below', 70, [20, 300], 'Hz', { step: 1 }),
      hearParam('Only the wind'),
    ],
    tune: ({ wind }) => ({ amount: Math.max(30, wind) }),
  },

  {
    type: 'dry',
    kind: 'audio',
    name: 'Less Room',
    about: 'Dries up an echoey room, so a voice sounds closer',
    words: 'reverb echo dereverb hall empty distant far',
    demo: { amount: 100, tail: 1.5 },
    delay: SPECTRUM,
    params: [
      num('amount', 'Take out', 55, [0, 100], '%'),
      num('tail', 'Room rings for', 0.6, [0.15, 3], 's', { step: 0.01 }),
      hearParam('Only the echo'),
    ],
  },

  {
    type: 'hum',
    kind: 'audio',
    name: 'Hum Remover',
    about: 'Takes out the electric hum of cables, lights and chargers',
    words: 'buzz mains ground loop electric 50 60 hz',
    demo: { depth: 60 },
    params: [
      num('base', 'Hum at', 60, [40, 400], 'Hz', { step: 0.1, log: false, soft: true, floor: 20 }),
      num('depth', 'Take out', 30, [0, 60], 'dB', { step: 0.5 }),
      num('times', 'Buzz above it', 8, [1, HUM_TIMES], 'tones', { whole: true, step: 0.1 }),
      num('width', 'Width', 3, [0.5, 40], 'Hz', { step: 0.1, log: false }),
    ],
    tune: ({ hum }) => (hum ? { base: hum } : {}),
  },

  {
    type: 'clicks',
    kind: 'audio',
    name: 'Click Remover',
    about: 'Mends clicks, ticks, mouth noises and crackle',
    words: 'pop tick crackle mouth lip smack record digital glitch',
    delay: MEND_DELAY,
    params: [
      num('amount', 'Finds', 55, [0, 100], '%'),
      num('longest', 'Longest click', 2, [0.2, 4], 'ms', { step: 0.1, log: false }),
      hearParam('Only the clicks'),
    ],
  },

  {
    type: 'unclip',
    kind: 'audio',
    name: 'Distortion Repair',
    about: 'Rebuilds peaks that were recorded too loud and cut off',
    words: 'clipping declip crackle too loud overload distorted',
    delay: MEND_DELAY,
    demo: { top: -9.2, level: 0 },
    params: [
      num('top', 'Cut off at', -0.5, [-24, 0], 'dB', { step: 0.1 }),
      num('level', 'Volume after', -4, [-18, 0], 'dB', { step: 0.5 }),
    ],
    tune: ({ top }) => (top ? { top: Math.round(200 * Math.log10(top)) / 10 } : {}),
  },

  {
    type: 'spots',
    kind: 'audio',
    name: 'Spot Repair',
    about: 'Takes out single noises, a cough, a phone or a squeak, that you mark in the Sound panel by time and pitch',
    words: 'spectral pitch cough phone ring beep squeak chair remove heal',
    demo: { spots: [[0.17, 0.33, 300, 20000, 60]] },
    delay: SPECTRUM,
    single: true,
    face: 'spots',
    places: true,
    lists: ({ spots }) => ({ spots: spotNumbers(spots) }),
    params: [
      { key: 'spots', label: 'Spots', type: 'list', v: [], keep: true, onFace: true },
      num('strength', 'Strength', 100, [0, 100], '%'),
      hearParam('Only what is taken out'),
    ],
  },
];

// How many dB of noise to take out, by how far the voice stands above it: a lot for a
// bad recording, little for a good one, so nothing is harmed needlessly. Without pauses
// the voice itself would pass for noise, so then none, and nothing to know it by.
const noiseToTake = (noise, above) =>
  above < 3 ? { take: 0 } : { profile: noise, take: Math.round(Math.max(6, Math.min(32, 44 - above * 0.65))) };
