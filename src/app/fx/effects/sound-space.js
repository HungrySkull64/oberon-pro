'use strict';
// Sound effects for space and movement. run() changes a block of interleaved stereo samples
// in place: samples, frames, params, state (kept between blocks) and media time
// in seconds. How these are written: catalog.js and sound.js.

const SOUND_SPACE_EFFECTS = [
  {
    type: 'echo',
    kind: 'audio',
    group: 'Space',
    name: 'Echo',
    about: 'Repeats that fade away',
    params: [
      num('time', 'Time', 320, [20, 1500], 'ms'),
      num('repeat', 'Repeats', 40, [0, 95], '%'),
      num('mix', 'Mix', 35, [0, 100], '%'),
    ],
    run(s, frames, p, st) {
      const line = (st.line ||= makeLine(FX_RATE * 2));
      const delay = Math.max(1, (p.time / 1000) * FX_RATE);
      const mix = p.mix / 100;
      for (let i = 0; i < frames; i++) {
        const l = readLine(line, 0, delay);
        const r = readLine(line, 1, delay);
        writeLine(line, s[2 * i] + l * (p.repeat / 100), s[2 * i + 1] + r * (p.repeat / 100));
        stepLine(line);
        s[2 * i] += l * mix;
        s[2 * i + 1] += r * mix;
      }
    },
  },

  {
    type: 'room',
    kind: 'audio',
    group: 'Space',
    name: 'Room',
    about: 'Reverb, from a small room to a cathedral',
    params: [
      num('size', 'Size', 60, [0, 100], '%'),
      num('damp', 'Softness', 45, [0, 100], '%'),
      num('mix', 'Mix', 30, [0, 100], '%'),
    ],
    // Reverb in the style of Freeverb (public domain): eight combs, four all-passes a side.
    run(s, frames, p, st) {
      if (!st.sides) {
        st.sides = [0, SPREAD].map((extra) => ({
          combs: COMBS.map((n) => ({ b: new Float32Array(n + extra), i: 0, low: 0 })),
          passes: ALLPASS.map((n) => ({ b: new Float32Array(n + extra), i: 0 })),
        }));
      }
      const fb = 0.7 + 0.28 * (p.size / 100);
      const damp = 0.4 * (p.damp / 50);
      const mix = p.mix / 100;
      for (let i = 0; i < frames; i++) {
        const input = (s[2 * i] + s[2 * i + 1]) * 0.03;
        for (let ch = 0; ch < 2; ch++) {
          let out = 0;
          for (const c of st.sides[ch].combs) {
            const y = c.b[c.i];
            c.low = y * (1 - damp) + c.low * damp;
            c.b[c.i] = input + c.low * fb;
            if (++c.i === c.b.length) c.i = 0;
            out += y;
          }
          for (const a of st.sides[ch].passes) {
            const y = a.b[a.i];
            a.b[a.i] = out + y * 0.5;
            out = y - out;
            if (++a.i === a.b.length) a.i = 0;
          }
          s[2 * i + ch] = s[2 * i + ch] * (1 - mix * 0.5) + out * mix;
        }
      }
    },
  },

  {
    type: 'chorus',
    kind: 'audio',
    group: 'Space',
    name: 'Chorus',
    about: 'One voice becomes several; short times give a jet-like swirl',
    params: [
      num('rate', 'Speed', 0.8, [0.02, 10], 'Hz', { step: 0.01 }),
      num('depth', 'Depth', 40, [0, 100], '%'),
      num('time', 'Time', 14, [1, 40], 'ms'),
      num('repeat', 'Feedback', 0, [0, 92], '%'),
      num('mix', 'Mix', 50, [0, 100], '%'),
    ],
    run(s, frames, p, st, t) {
      const line = (st.line ||= makeLine(8192));
      const back = (st.back ||= [0, 0]);
      const mix = p.mix / 100;
      const base = (p.time / 1000) * FX_RATE;
      for (let i = 0; i < frames; i++) {
        writeLine(line, s[2 * i] + back[0], s[2 * i + 1] + back[1]);
        const a = 2 * Math.PI * p.rate * (t + i / FX_RATE);
        for (let ch = 0; ch < 2; ch++) {
          const wet = readLine(line, ch, 1 + base * (1 + (p.depth / 100) * 0.9 * Math.sin(a + ch * 1.6)));
          back[ch] = wet * (p.repeat / 100);
          s[2 * i + ch] = s[2 * i + ch] * (1 - mix * 0.5) + wet * mix * 0.7;
        }
        stepLine(line);
      }
    },
  },

  {
    type: 'width',
    kind: 'audio',
    group: 'Space',
    name: 'Width',
    about: 'From mono to extra wide',
    params: [
      num('width', 'Width', 150, [0, 300], '%'),
      pick('swap', 'Sides', 'keep', [
        ['keep', 'As they are'],
        ['swap', 'Swapped'],
      ]),
    ],
    run(s, frames, p) {
      const w = (p.width / 100) * (p.swap === 'swap' ? -1 : 1);
      for (let i = 0; i < frames; i++) {
        const mid = (s[2 * i] + s[2 * i + 1]) / 2;
        const side = ((s[2 * i] - s[2 * i + 1]) / 2) * w;
        s[2 * i] = mid + side;
        s[2 * i + 1] = mid - side;
      }
    },
  },

  {
    type: 'submerge',
    kind: 'audio',
    group: 'Wave Cut Originals',
    name: 'Submerge',
    about: 'Sound from below the surface',
    params: [num('depth', 'Depth', 65, [0, 100], '%'), num('sway', 'Sway', 40, [0, 100], '%')],
    run(s, frames, p, st, t) {
      // A lowpass that breathes, plus a slow wobble in pitch.
      const line = (st.line ||= makeLine(4096));
      const depth = p.depth / 100;
      const sway = p.sway / 100;
      for (let i = 0; i < frames; i++) {
        writeLine(line, s[2 * i], s[2 * i + 1]);
        for (let ch = 0; ch < 2; ch++) {
          const wobble = Math.sin(2 * Math.PI * 0.35 * (t + i / FX_RATE) + ch * 0.9);
          s[2 * i + ch] = readLine(line, ch, 1200 + 700 * sway * wobble);
        }
        stepLine(line);
      }
      for (let i = 0; i < frames; i += 64) {
        const f = 9000 * Math.pow(0.028, depth) * (1 + 0.35 * sway * Math.sin(2 * Math.PI * 0.21 * (t + i / FX_RATE)));
        for (let n = 0; n < 2; n++) runBiquad(s, i, Math.min(frames, i + 64), biquad('lowpass', f, 0.8), memory(st, n));
      }
    },
  },

  {
    type: 'tide',
    kind: 'audio',
    group: 'Wave Cut Originals',
    name: 'Tide',
    about: 'Sound rolls in and out, side to side',
    demo: { amount: 100, speed: 1.2 },
    params: [num('amount', 'Amount', 60, [0, 100], '%'), num('speed', 'Speed', 0.25, [0.02, 4], 'Hz')],
    run(s, frames, p, st, t) {
      const amount = p.amount / 100;
      for (let i = 0; i < frames; i++) {
        const a = 2 * Math.PI * p.speed * (t + i / FX_RATE);
        const swell = 1 - amount * 0.75 * (0.5 - 0.5 * Math.cos(a * 2));
        const side = amount * 0.8 * Math.sin(a);
        s[2 * i] *= swell * (1 - Math.max(0, side));
        s[2 * i + 1] *= swell * (1 + Math.min(0, side));
      }
    },
  },
];
