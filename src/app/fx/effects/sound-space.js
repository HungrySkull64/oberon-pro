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
    type: 'bounce',
    kind: 'audio',
    group: 'Space',
    name: 'Bouncing Echo',
    about: 'Echoes that jump from ear to ear and get duller',
    demo: { time: 120, repeat: 75, mix: 80 },
    params: [
      num('time', 'Time', 280, [20, 1500], 'ms'),
      num('repeat', 'Repeats', 50, [0, 95], '%'),
      num('width', 'Side to side', 100, [0, 100], '%'),
      num('dull', 'Gets duller', 40, [0, 100], '%'),
      num('mix', 'Mix', 45, [0, 100], '%'),
    ],
    run(s, frames, p, st) {
      const line = (st.line ||= makeLine(FX_RATE * 2));
      const low = (st.low ||= [0, 0]);
      const delay = Math.max(1, (p.time / 1000) * FX_RATE);
      const cross = p.width / 100;
      const open = 1 - 0.85 * (p.dull / 100);
      for (let i = 0; i < frames; i++) {
        const wet = [readLine(line, 0, delay), readLine(line, 1, delay)];
        const mid = (s[2 * i] + s[2 * i + 1]) / 2;
        for (let ch = 0; ch < 2; ch++) low[ch] += (wet[ch] - low[ch]) * open;
        const back = p.repeat / 100;
        const send = (ch) => low[ch] * (1 - cross) + low[1 - ch] * cross;
        // New sound goes in on the left only when the echo is fully side to side.
        const left = s[2 * i] * (1 - cross) + mid * cross;
        writeLine(line, left + send(0) * back, s[2 * i + 1] * (1 - cross) + send(1) * back);
        stepLine(line);
        for (let ch = 0; ch < 2; ch++) s[2 * i + ch] += wet[ch] * (p.mix / 100);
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
    run(s, frames, p, st) {
      const mix = p.mix / 100;
      for (let i = 0; i < frames; i++) {
        reverbStep(st, s[2 * i] + s[2 * i + 1], p.size / 100, 0.8 * (p.damp / 100));
        for (let ch = 0; ch < 2; ch++) s[2 * i + ch] = s[2 * i + ch] * (1 - mix * 0.5) + st.wet[ch] * mix;
      }
    },
  },

  {
    type: 'nextroom',
    kind: 'audio',
    group: 'Space',
    name: 'Next Room',
    about: 'Heard through a wall. Keyframe the door to walk in',
    demo: { door: 25 },
    params: [
      num('door', 'Door open', 10, [0, 100], '%'),
      num('wall', 'Wall', 60, [0, 100], '%'),
      num('room', 'Room', 35, [0, 100], '%'),
    ],
    run(s, frames, p, st) {
      const shut = 1 - p.door / 100;
      const hz = 18000 * Math.pow(0.05 - 0.035 * (p.wall / 100), shut);
      for (let i = 0; i < frames; i++) {
        const mid = (s[2 * i] + s[2 * i + 1]) / 2;
        for (let ch = 0; ch < 2; ch++) s[2 * i + ch] += (mid - s[2 * i + ch]) * shut;
      }
      for (let n = 0; n < 2; n++) runBiquad(s, 0, frames, biquad('lowpass', hz, 0.707), memory(st, n));
      runBiquad(s, 0, frames, biquad('peak', 130, 1.5, 7 * shut), memory(st, 2)); // walls hum along with the bass
      const wet = (p.room / 100) * (0.35 + 0.65 * shut);
      for (let i = 0; i < frames; i++) {
        reverbStep(st, s[2 * i] + s[2 * i + 1], 0.35, 0.6);
        for (let ch = 0; ch < 2; ch++) s[2 * i + ch] = s[2 * i + ch] * (1 - shut * 0.35) + st.wet[ch] * wet;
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
];
