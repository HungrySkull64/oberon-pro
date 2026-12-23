'use strict';
// Sound effects that mend a bad recording. Each does one thing; `rescue`, in
// sound-rescue.js, does most of it at once. `tune` sets one up for a clip from what
// checkSound() heard in it. How these are written: catalog.js and sound.js.

const hearParam = (rest) =>
  pick('hear', 'Hear', 'clean', [
    ['clean', 'The result'],
    ['taken', rest],
  ]);
// A state of its own for each step inside one effect.
const stepOf = (st, name) => ((st.steps ||= {})[name] ||= {});

const HUM_TIMES = 16; // the most multiples of the hum that are taken out
function runHum(st, s, frames, { base, times, depth, width }) {
  for (let n = 1; n <= Math.min(times, HUM_TIMES); n++)
    runBiquad(s, 0, frames, biquad('peak', base * n, (base * n) / width, -depth / Math.sqrt(n)), memory(st, n));
}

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
    run(s, frames, p, st) {
      const { extra, smooth, low, mid, high } = p;
      const want = { noise: p.amount, profile: p.profile, extra, smooth, low, mid, high, flip: p.hear === 'taken' };
      cleanSpectrum(st, s, frames, want);
    },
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
    run(s, frames, p, st) {
      const flip = p.hear === 'taken';
      cleanSpectrum(st, s, frames, { wind: p.amount, reach: p.reach, flip });
      if (flip) return;
      for (const n of [0, 1]) runBiquad(s, 0, frames, biquad('highpass', p.cut, 0.7), memory(st, n));
    },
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
    run(s, frames, p, st) {
      cleanSpectrum(st, s, frames, { echo: p.amount, tail: p.tail, flip: p.hear === 'taken' });
    },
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
    run(s, frames, p, st) {
      runHum(st, s, frames, p);
    },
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
    run(s, frames, p, st) {
      const times = 60 * Math.pow(0.06, p.amount / 100);
      const find = p.amount > 0 ? (x) => findClicks(x, times, (p.longest / 1000) * FX_RATE + 5) : () => [];
      mendRun(st, s, frames, { find, flip: p.hear === 'taken' });
    },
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
    run(s, frames, p, st) {
      const top = dbGain(p.top) * 0.999;
      // A rebuilt peak lies above where it was cut, never below, nor absurdly high.
      // The longer the gap, the less the guess is worth.
      const check = (was, y, length) => {
        const over = Math.max(0, Math.min(top * 1.5, Math.abs(y) - Math.abs(was))) * Math.min(1, 40 / length);
        return Math.sign(was) * (Math.abs(was) + (y * was > 0 ? over : 0));
      };
      mendRun(st, s, frames, { find: (x) => findTops(x, top), check });
      const g = dbGain(p.level);
      for (let i = 0; i < frames * 2; i++) s[i] *= g;
    },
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
    params: [
      { key: 'spots', label: 'Spots', type: 'list', v: [], keep: true, onFace: true },
      num('strength', 'Strength', 100, [0, 100], '%'),
      hearParam('Only what is taken out'),
    ],
    run(s, frames, p, st, t, placeAt) {
      const { spots, strength } = p;
      repairSpots(st, s, frames, { spots, strength: strength / 100, flip: p.hear === 'taken' }, placeAt);
    },
  },
];

// How many dB of noise to take out, by how far the voice stands above it: a lot for a
// bad recording, little for a good one, so nothing is harmed needlessly. Without pauses
// the voice itself would pass for noise, so then none, and nothing to know it by.
const noiseToTake = (noise, above) =>
  above < 3 ? { take: 0 } : { profile: noise, take: Math.round(Math.max(6, Math.min(32, 44 - above * 0.65))) };
