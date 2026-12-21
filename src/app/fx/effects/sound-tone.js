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
    run(s, frames, p, st) {
      if (p.low) runBiquad(s, 0, frames, biquad('lowshelf', 140, 0.707, p.low), memory(st, 0));
      if (p.mid) runBiquad(s, 0, frames, biquad('peak', 1200, 0.6, p.mid), memory(st, 1));
      if (p.high) runBiquad(s, 0, frames, biquad('highshelf', 6500, 0.707, p.high), memory(st, 2));
    },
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
    run(s, frames, p, st) {
      if (p.low > 20)
        for (let n = 0; n < 2; n++)
          runBiquad(s, 0, frames, biquad('highpass', p.low, [0.541, 1.307][n]), memory(st, n));
      if (p.high < 20000)
        for (let n = 0; n < 2; n++)
          runBiquad(s, 0, frames, biquad('lowpass', p.high, [0.541, 1.307][n]), memory(st, 2 + n));
    },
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
    type: 'phone',
    kind: 'audio',
    group: 'Tone',
    name: 'Phone Call',
    about: 'Thin, crunchy phone speaker',
    params: [num('mix', 'Amount', 100, [0, 100], '%')],
    run(s, frames, p, st) {
      const mix = p.mix / 100;
      const dry = s.slice(0, frames * 2);
      for (let i = 0; i < frames; i++) s[2 * i] = s[2 * i + 1] = (s[2 * i] + s[2 * i + 1]) / 2;
      for (let n = 0; n < 2; n++) runBiquad(s, 0, frames, biquad('highpass', 420, 0.8), memory(st, n));
      for (let i = 0; i < frames * 2; i++) s[i] = Math.tanh(s[i] * 5) * 0.45;
      for (let n = 0; n < 2; n++) runBiquad(s, 0, frames, biquad('lowpass', 3000, 0.9), memory(st, 2 + n));
      for (let i = 0; i < frames * 2; i++) s[i] = dry[i] + (s[i] - dry[i]) * mix;
    },
  },

  {
    type: 'pitch',
    kind: 'audio',
    group: 'Tone',
    name: 'Pitch',
    about: 'Higher or lower without changing speed',
    demo: { shift: 7 },
    params: [
      num('shift', 'Shift', 4, [-24, 24], 'st'),
      num('fine', 'Fine', 0, [-100, 100], 'ct'),
      num('smooth', 'Smoothness', 50, [0, 100], '%'),
      num('mix', 'Mix', 100, [0, 100], '%'),
    ],
    run(s, frames, p, st) {
      // Two overlapping readers run through a short stretch of sound at the new speed.
      const line = (st.line ||= makeLine(16384));
      const size = 1024 + (p.smooth / 100) * 4096;
      const step = 1 - Math.pow(2, (p.shift + p.fine / 100) / 12);
      const mix = p.mix / 100;
      let at = st.at || 0;
      for (let i = 0; i < frames; i++) {
        writeLine(line, s[2 * i], s[2 * i + 1]);
        at = (((at + step / size) % 1) + 1) % 1;
        const other = (at + 0.5) % 1;
        const loud = Math.sin(Math.PI * at) ** 2;
        for (let ch = 0; ch < 2; ch++) {
          const wet = readLine(line, ch, 1 + at * size) * loud + readLine(line, ch, 1 + other * size) * (1 - loud);
          s[2 * i + ch] += (wet - s[2 * i + ch]) * mix;
        }
        stepLine(line);
      }
      st.at = at;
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
    type: 'sweep',
    kind: 'audio',
    group: 'Tone',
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
    run(s, frames, p, st) {
      runBiquad(s, 0, frames, biquad(p.kind, p.freq, 0.7 + (p.peak / 100) ** 2 * 9), memory(st, 0));
      runBiquad(s, 0, frames, biquad(p.kind, p.freq, 0.7), memory(st, 1));
    },
  },

  {
    type: 'ring',
    kind: 'audio',
    group: 'Tone',
    name: 'Robot',
    about: 'Metallic voices, from gentle wobble to alien',
    params: [num('freq', 'Tone', 80, [1, 2000], 'Hz', { step: 1 }), num('mix', 'Mix', 70, [0, 100], '%')],
    run(s, frames, p, st) {
      const mix = p.mix / 100;
      let a = st.a || 0;
      for (let i = 0; i < frames; i++) {
        a = (a + (2 * Math.PI * p.freq) / FX_RATE) % (2 * Math.PI);
        const g = 1 - mix + mix * 1.4 * Math.sin(a);
        s[2 * i] *= g;
        s[2 * i + 1] *= g;
      }
      st.a = a;
    },
  },
];
