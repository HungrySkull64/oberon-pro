'use strict';
// Sound effects for loudness. run() changes a block of interleaved stereo samples
// in place: samples, frames, params, state (kept between blocks) and media time
// in seconds. How these are written: catalog.js and sound.js.

const SOUND_LEVEL_EFFECTS = [
  {
    type: 'volume',
    kind: 'audio',
    group: 'Level',
    name: 'Volume',
    about: 'Louder or quieter',
    demo: { level: -9 },
    single: true,
    params: [num('level', 'Level', 0, [-60, 15], 'dB', { step: 0.1 })],
    run(s, frames, p) {
      const g = dbGain(p.level);
      for (let i = 0; i < frames * 2; i++) s[i] *= g;
    },
  },

  {
    type: 'pan',
    kind: 'audio',
    group: 'Level',
    name: 'Pan',
    about: 'Left or right',
    demo: { pos: -75 },
    params: [num('pos', 'Position', 0, [-100, 100])],
    run(s, frames, p) {
      // The near side stays put, the far side drops away.
      const x = p.pos / 100;
      const l = x > 0 ? Math.cos((x * Math.PI) / 2) : 1;
      const r = x < 0 ? Math.cos((x * Math.PI) / 2) : 1;
      for (let i = 0; i < frames; i++) {
        s[2 * i] *= l;
        s[2 * i + 1] *= r;
      }
    },
  },

  {
    type: 'leveler',
    kind: 'audio',
    group: 'Level',
    name: 'Leveler',
    about: 'Evens out loud and quiet, good on voices',
    params: [
      num('threshold', 'Starts at', -24, [-60, 0], 'dB'),
      num('ratio', 'Strength', 4, [1, 20], ':1'),
      num('attack', 'Attack', 8, [0.1, 100], 'ms'),
      num('release', 'Release', 160, [10, 1000], 'ms'),
      num('gain', 'Boost', 4, [0, 24], 'dB'),
    ],
    run(s, frames, p, st) {
      const up = Math.exp(-1 / ((p.attack / 1000) * FX_RATE));
      const down = Math.exp(-1 / ((p.release / 1000) * FX_RATE));
      const slope = 1 - 1 / p.ratio;
      const makeup = dbGain(p.gain);
      let env = st.env || 0; // how many dB it is holding back right now
      for (let i = 0; i < frames; i++) {
        const peak = Math.max(Math.abs(s[2 * i]), Math.abs(s[2 * i + 1]));
        const over = peak > 1e-6 ? Math.max(0, 20 * Math.log10(peak) - p.threshold) * slope : 0;
        const k = over > env ? up : down;
        env = over + (env - over) * k;
        const g = dbGain(-env) * makeup;
        s[2 * i] *= g;
        s[2 * i + 1] *= g;
      }
      st.env = env;
    },
  },

  {
    type: 'limiter',
    kind: 'audio',
    group: 'Level',
    name: 'Loud',
    about: 'As loud as you like without ever clipping',
    demo: { boost: 14 },
    params: [
      num('boost', 'Boost', 8, [0, 30], 'dB'),
      num('top', 'Never above', -1, [-24, 0], 'dB'),
      num('release', 'Release', 120, [10, 1000], 'ms'),
    ],
    run(s, frames, p, st) {
      // The sound waits 2 ms, so the level is already down when a peak arrives.
      const wait = 96;
      const line = (st.line ||= makeLine(256));
      const boost = dbGain(p.boost);
      const top = dbGain(p.top);
      const fall = glideOver(0.5);
      const rise = glideOver(p.release);
      let g = st.g ?? 1;
      let want = st.want ?? 1;
      let hold = st.hold || 0;
      for (let i = 0; i < frames; i++) {
        const l = s[2 * i] * boost;
        const r = s[2 * i + 1] * boost;
        writeLine(line, l, r);
        const need = Math.min(1, top / Math.max(1e-9, Math.abs(l), Math.abs(r)));
        if (need <= want || hold <= 0) {
          want = need;
          hold = wait;
        } else hold--;
        g += (want - g) * (want < g ? fall : rise);
        for (let ch = 0; ch < 2; ch++) s[2 * i + ch] = Math.max(-top, Math.min(top, readLine(line, ch, wait) * g));
        stepLine(line);
      }
      Object.assign(st, { g, want, hold });
    },
  },

  {
    type: 'gate',
    kind: 'audio',
    group: 'Level',
    name: 'Quiet Gaps',
    about: 'Silences room noise between words',
    demo: { threshold: -14, release: 30 },
    params: [num('threshold', 'Below', -42, [-80, 0], 'dB'), num('release', 'Fade', 180, [10, 1000], 'ms')],
    run(s, frames, p, st) {
      const open = dbGain(p.threshold);
      const rise = Math.exp(-1 / (0.003 * FX_RATE));
      const fall = Math.exp(-1 / ((p.release / 1000) * FX_RATE));
      const hold = 0.08 * FX_RATE;
      let g = st.g ?? 1;
      let left = st.left ?? hold;
      for (let i = 0; i < frames; i++) {
        const peak = Math.max(Math.abs(s[2 * i]), Math.abs(s[2 * i + 1]));
        if (peak >= open) left = hold;
        else left--;
        const want = left > 0 ? 1 : 0;
        g = want + (g - want) * (want > g ? rise : fall);
        s[2 * i] *= g;
        s[2 * i + 1] *= g;
      }
      st.g = g;
      st.left = Math.max(0, left);
    },
  },
];
