'use strict';
// Sound effects that make a voice better: one that rescues a whole bad recording,
// one that polishes a good one, and one that keeps it equally loud. They run in the engine
// (engine/core/src/sound/rescue.rs). How these are written: catalog.js and engine-steps.js.

const LIMITER_DELAY = 96; // samples the limiter at their end holds sound back

const SOUND_RESCUE_EFFECTS = [
  {
    type: 'rescue',
    kind: 'audio',
    name: 'Rescue Recording',
    about: 'Fixes a bad recording all at once: noise, wind, echo, hum, and a clear, even voice',
    words: 'enhance outdoor outside clean noise bad fix improve podcast lecture repair',
    demo: { noise: 45, level: -14 },
    delay: SPECTRUM + LIMITER_DELAY,
    single: true,
    params: [
      num('noise', 'Less noise', 18, [0, 50], 'dB', { step: 0.5 }),
      num('wind', 'Less wind', 25, [0, 100], '%'),
      num('echo', 'Less room', 20, [0, 100], '%'),
      num('clear', 'Clearer voice', 40, [0, 100], '%'),
      num('even', 'Even loudness', 70, [0, 100], '%'),
      num('level', 'How loud', -18, [-36, -8], 'dB', { step: 0.5 }),
      pick('hum', 'Electric hum', '0', [
        ['0', 'None'],
        ['50', '50 Hz (Europe, Asia)'],
        ['60', '60 Hz (Americas)'],
      ]),
      pick('hear', 'Hear', 'clean', [
        ['clean', 'The result'],
        ['taken', 'Only what is taken out'],
      ]),
      num('extra', 'Counts as noise', 2, [-10, 20], 'dB', { fold: 'Fine tuning', step: 0.5 }),
      num('smooth', 'Smoothness', 60, [0, 100], '%', { fold: 'Fine tuning' }),
      num('low', 'More noise in lows', 0, [-15, 15], 'dB', { fold: 'Fine tuning', step: 0.5 }),
      num('mid', 'More noise in middle', 0, [-15, 15], 'dB', { fold: 'Fine tuning', step: 0.5 }),
      num('high', 'More noise in highs', 0, [-15, 15], 'dB', { fold: 'Fine tuning', step: 0.5 }),
      num('reach', 'Wind comes up to', 500, [120, 2000], 'Hz', { fold: 'Fine tuning', step: 1 }),
      num('tail', 'Room rings for', 0.6, [0.15, 3], 's', { fold: 'Fine tuning', step: 0.01 }),
      num('cut', 'Nothing below', 75, [20, 300], 'Hz', { fold: 'Fine tuning', step: 1 }),
      num('softs', 'Soft S', 35, [0, 100], '%', { fold: 'Fine tuning' }),
    ],
    tune: ({ noise, quiet, voice, hum, wind }) => {
      const { profile, take } = noiseToTake(noise, voice - quiet);
      return { noise: take, wind: wind < 20 ? 15 : wind, hum: String(hum), profile, voice: Math.round(voice) };
    },
    lists: profileList,
  },

  {
    type: 'polish',
    kind: 'audio',
    name: 'Voice Polish',
    about: 'Makes a clean voice sound produced: warm, clear and close',
    words: 'enhance podcast radio clarity presence improve',
    demo: { punch: 100 },
    delay: LIMITER_DELAY,
    params: [
      num('warm', 'Warmth', 25, [-100, 100], '%'),
      num('mud', 'Less mud', 35, [0, 100], '%'),
      num('clear', 'Clearness', 45, [0, 100], '%'),
      num('air', 'Air', 35, [0, 100], '%'),
      num('punch', 'Close and steady', 45, [0, 100], '%'),
      num('softs', 'Soft S', 40, [0, 100], '%'),
      num('level', 'Volume', 0, [-24, 24], 'dB', { step: 0.5 }),
    ],
  },

  {
    type: 'even',
    kind: 'audio',
    name: 'Even Loudness',
    about: 'Rides the volume for you: brings up quiet talkers and holds back loud ones',
    words: 'level automatic gain agc normalize quiet loud steady',
    demo: { level: -10, speed: 5 },
    delay: LIMITER_DELAY,
    params: [
      num('level', 'How loud', -18, [-36, -8], 'dB', { step: 0.5 }),
      num('strength', 'Strength', 80, [0, 100], '%'),
      num('most', 'Changes at most', 18, [0, 40], 'dB', { step: 0.5 }),
      num('speed', 'Speed', 1, [0.2, 5], 'times', { step: 0.05 }),
    ],
    tune: ({ voice }) => ({ voice: Math.round(voice) }),
  },
];
