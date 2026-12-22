'use strict';
// Sound effects for tone and pitch. run() changes a block of interleaved stereo samples
// in place: samples, frames, params, state (kept between blocks) and media time
// in seconds. How these are written: catalog.js and sound.js.

const SOUND_TONE_EFFECTS = [
  {
    type: 'eq',
    kind: 'audio',
    group: 'Tone',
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
    run: runFilters,
  },

  {
    type: 'equalizer',
    kind: 'audio',
    group: 'Tone',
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
    run: runFilters,
  },

  {
    type: 'cut',
    kind: 'audio',
    group: 'Tone',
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
    run: runFilters,
  },

  {
    type: 'drive',
    kind: 'audio',
    group: 'Tone',
    name: 'Drive',
    about: 'Warmth into distortion',
    params: [num('amount', 'Drive', 35, [0, 100], '%'), num('mix', 'Mix', 100, [0, 100], '%')],
    run(s, frames, p) {
      const k = 1 + Math.pow(p.amount / 100, 2) * 40;
      const level = 1 / Math.tanh(k * 0.5) / 2; // keeps a half-scale signal about as loud
      const mix = p.mix / 100;
      for (let i = 0; i < frames * 2; i++) s[i] += (Math.tanh(s[i] * k) * level - s[i]) * mix;
    },
  },

  {
    type: 'crush',
    kind: 'audio',
    group: 'Tone',
    name: 'Bit Crush',
    about: 'Old game console crunch',
    demo: { bits: 3 },
    params: [
      num('bits', 'Bits', 8, [1, 16]),
      num('rate', 'Sample rate', 12000, [500, 48000], 'Hz', { step: 50 }),
      num('mix', 'Mix', 100, [0, 100], '%'),
    ],
    run(s, frames, p, st) {
      const levels = Math.pow(2, p.bits - 1);
      const mix = p.mix / 100;
      let phase = st.phase ?? 1;
      const held = (st.held ||= [0, 0]);
      for (let i = 0; i < frames; i++) {
        phase += p.rate / FX_RATE;
        if (phase >= 1) {
          phase -= Math.floor(phase);
          for (let ch = 0; ch < 2; ch++) held[ch] = Math.round(s[2 * i + ch] * levels) / levels;
        }
        for (let ch = 0; ch < 2; ch++) s[2 * i + ch] += (held[ch] - s[2 * i + ch]) * mix;
      }
      st.phase = phase;
    },
  },

  {
    type: 'bass',
    kind: 'audio',
    group: 'Tone',
    name: 'Deep Bass',
    about: 'Bigger bass, with extra notes on top so small speakers show it too',
    params: [
      num('amount', 'Boost', 8, [0, 24], 'dB'),
      num('freq', 'Below', 110, [40, 400], 'Hz', { step: 1 }),
      num('grit', 'Grit', 35, [0, 100], '%'),
    ],
    run(s, frames, p, st) {
      const low = s.slice(0, frames * 2);
      for (let n = 0; n < 2; n++) runBiquad(low, 0, frames, biquad('lowpass', p.freq, 0.707), memory(st, n));
      const up = dbGain(p.amount) - 1;
      const grit = low.map((x) => Math.tanh(x * 6) * 0.5 * (p.grit / 100));
      runBiquad(grit, 0, frames, biquad('highpass', p.freq, 0.707), memory(st, 2));
      for (let i = 0; i < frames * 2; i++) s[i] += low[i] * up + grit[i];
    },
  },

  {
    type: 'air',
    kind: 'audio',
    group: 'Tone',
    name: 'Sparkle',
    about: 'Adds shine that was never in the recording, good on dull sound',
    demo: { amount: 100, freq: 1000 },
    params: [num('amount', 'Amount', 35, [0, 100], '%'), num('freq', 'Above', 4000, [1000, 12000], 'Hz', { step: 10 })],
    run(s, frames, p, st) {
      const top = s.slice(0, frames * 2);
      runBiquad(top, 0, frames, biquad('highpass', p.freq, 0.707), memory(st, 0));
      for (let i = 0; i < frames * 2; i++) top[i] = Math.tanh(top[i] * 4 + 0.3) - 0.2913;
      runBiquad(top, 0, frames, biquad('highpass', p.freq, 0.707), memory(st, 1));
      for (let i = 0; i < frames * 2; i++) s[i] += top[i] * (p.amount / 100) * 0.6;
    },
  },

  {
    type: 'vinyl',
    kind: 'audio',
    group: 'Tone',
    name: 'Old Record',
    about: 'Crackle, hiss and a slightly bent record',
    demo: { crackle: 100, hiss: 60 },
    params: [
      num('crackle', 'Crackle', 45, [0, 100], '%'),
      num('hiss', 'Hiss', 20, [0, 100], '%'),
      num('bend', 'Bent record', 25, [0, 100], '%'),
      num('age', 'Age', 50, [0, 100], '%'),
    ],
    run(s, frames, p, st, t) {
      const line = (st.line ||= makeLine(2048));
      const from = Math.round(t * FX_RATE);
      let pop = st.pop || 0;
      for (let i = 0; i < frames; i++) {
        const n = from + i;
        writeLine(line, s[2 * i], s[2 * i + 1]);
        const back = 700 * (1 + (p.bend / 100) * 0.9 * Math.sin((2 * Math.PI * 0.55 * n) / FX_RATE)); // 33 turns a minute
        const chance = noiseAt(n, 1);
        if (chance > 1 - 0.0006 * (p.crackle / 100)) pop = noiseAt(n, 2);
        pop *= 0.72;
        const dirt = pop * 0.5 + noiseAt(n, 3) * 0.02 * (p.hiss / 100);
        for (let ch = 0; ch < 2; ch++) s[2 * i + ch] = readLine(line, ch, back) + dirt;
        stepLine(line);
      }
      st.pop = pop;
      runBiquad(s, 0, frames, biquad('lowpass', 20000 * Math.pow(0.2, p.age / 100), 0.707), memory(st, 0));
      runBiquad(s, 0, frames, biquad('highpass', 20 * Math.pow(12, p.age / 100), 0.707), memory(st, 1));
    },
  },
];
