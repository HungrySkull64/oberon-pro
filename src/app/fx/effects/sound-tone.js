'use strict';
// Sound effects for tone and pitch. They run in the engine (tone.rs and filters.rs in
// engine/core/src/sound/). How these are written: catalog.js and engine-steps.js. The ones
// that are only filters also list them here in filters(params), as [kind, frequency, q, dB],
// so the Adjust panel can draw the same curve. null: none.

const SOUND_TONE_EFFECTS = [
  {
    type: 'eq',
    kind: 'audio',
    name: 'Tone',
    about: 'Bass, middle and treble',
    demo: { low: -18, high: 8 },
    params: [
      num('low', 'Bass', 0, [-18, 18], 'dB'),
      num('mid', 'Middle', 0, [-18, 18], 'dB'),
      num('high', 'Treble', 0, [-18, 18], 'dB'),
    ],
    filters: (p) => [
      ['lowshelf', 140, 0.707, p.low],
      ['peak', 1200, 0.6, p.mid],
      ['highshelf', 6500, 0.707, p.high],
    ],
    points: [
      { at: 140, y: 'low' },
      { at: 1200, y: 'mid' },
      { at: 6500, y: 'high' },
    ],
  },

  {
    type: 'equalizer',
    kind: 'audio',
    name: 'Equalizer',
    about: 'Shape every part of the sound: drag the five points on the curve',
    demo: { g1: -15, g3: 10, g5: 12 },
    params: [
      ...[
        ['1', 'Deep', 90],
        ['2', 'Low', 280],
        ['3', 'Middle', 1000],
        ['4', 'Bright', 3500],
        ['5', 'Air', 9000],
      ].flatMap(([n, label, hz]) => [
        num(`g${n}`, label, 0, [-24, 24], 'dB', { step: 0.1 }),
        num(`f${n}`, `${label} at`, hz, [20, 20000], 'Hz', { fold: 'All the numbers' }),
        num(`w${n}`, `${label} width`, 50, [0, 100], '%', { fold: 'All the numbers' }),
      ]),
    ],
    points: ['1', '2', '3', '4', '5'].map((n) => ({ x: `f${n}`, y: `g${n}`, w: `w${n}` })),
    filters: (p) =>
      ['1', '2', '3', '4', '5'].map((n) => {
        const kind = { 1: 'lowshelf', 5: 'highshelf' }[n] || 'peak';
        const q = kind === 'peak' ? 5 * Math.pow(0.06, p[`w${n}`] / 100) : 1.2 - p[`w${n}`] / 110;
        return [kind, p[`f${n}`], q, p[`g${n}`]];
      }),
  },

  {
    type: 'cut',
    kind: 'audio',
    name: 'Low & High Cut',
    about: 'Remove rumble or hiss',
    demo: { low: 500 },
    params: [
      num('low', 'Cut below', 80, [20, 2000], 'Hz', { step: 1 }),
      num('high', 'Cut above', 20000, [200, 20000], 'Hz', { step: 10 }),
    ],
    filters: (p) => [
      ...(p.low > 20 ? [0.541, 1.307].map((q) => ['highpass', p.low, q]) : [null, null]),
      ...(p.high < 20000 ? [0.541, 1.307].map((q) => ['lowpass', p.high, q]) : []),
    ],
    points: [{ x: 'low' }, { x: 'high' }],
  },

  {
    type: 'drive',
    kind: 'audio',
    name: 'Drive',
    about: 'Warmth into distortion',
    params: [num('amount', 'Drive', 35, [0, 100], '%'), num('mix', 'Mix', 100, [0, 100], '%')],
  },

  {
    type: 'crush',
    kind: 'audio',
    name: 'Bit Crush',
    about: 'Old game console crunch',
    demo: { bits: 3 },
    params: [
      num('bits', 'Bits', 8, [1, 16]),
      num('rate', 'Sample rate', 12000, [500, 48000], 'Hz', { step: 50 }),
      num('mix', 'Mix', 100, [0, 100], '%'),
    ],
  },

  {
    type: 'bass',
    kind: 'audio',
    name: 'Deep Bass',
    about: 'Bigger bass, with extra notes on top so small speakers show it too',
    params: [
      num('amount', 'Boost', 8, [0, 24], 'dB'),
      num('freq', 'Below', 110, [40, 400], 'Hz', { step: 1 }),
      num('grit', 'Grit', 35, [0, 100], '%'),
    ],
  },

  {
    type: 'air',
    kind: 'audio',
    name: 'Sparkle',
    about: 'Adds shine that was never in the recording, good on dull sound',
    demo: { amount: 100, freq: 1000 },
    params: [num('amount', 'Amount', 35, [0, 100], '%'), num('freq', 'Above', 4000, [1000, 12000], 'Hz', { step: 10 })],
  },

  {
    type: 'vinyl',
    kind: 'audio',
    name: 'Old Record',
    about: 'Crackle, hiss and a slightly bent record',
    demo: { crackle: 100, hiss: 60 },
    params: [
      num('crackle', 'Crackle', 45, [0, 100], '%'),
      num('hiss', 'Hiss', 20, [0, 100], '%'),
      num('bend', 'Bent record', 25, [0, 100], '%'),
      num('age', 'Age', 50, [0, 100], '%'),
    ],
  },
];
