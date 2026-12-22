'use strict';
// Sound effects that keep moving. run() changes a block of interleaved stereo samples
// in place: samples, frames, params, state (kept between blocks) and media time
// in seconds. How these are written: catalog.js and sound.js.

const SOUND_MOTION_EFFECTS = [
  {
    type: 'sweep',
    kind: 'audio',
    group: 'Movement',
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
    filters: (p) => [
      [p.kind, p.freq, 0.7 + (p.peak / 100) ** 2 * 9],
      [p.kind, p.freq, 0.7],
    ],
    points: [{ x: 'freq', y: 'peak' }],
    run: runFilters,
  },

  {
    type: 'wah',
    kind: 'audio',
    group: 'Movement',
    name: 'Wah',
    about: 'A filter that opens and closes, by itself or with the sound',
    demo: { low: 100, high: 6000 },
    params: [
      pick('kind', 'Follows', 'sound', [
        ['sound', 'How loud it is'],
        ['time', 'A steady swing'],
      ]),
      num('low', 'Closed at', 300, [60, 4000], 'Hz', { step: 1 }),
      num('high', 'Open at', 2600, [200, 12000], 'Hz', { step: 1 }),
      num('speed', 'Speed', 2, [0.05, 12], 'Hz'),
      num('peak', 'Sharpness', 55, [0, 100], '%'),
      num('mix', 'Mix', 90, [0, 100], '%'),
    ],
    run(s, frames, p, st, t) {
      const dry = s.slice(0, frames * 2);
      const q = 0.8 + (p.peak / 100) * 7;
      const gain = p.kind === 'time' ? 2.2 : 4.5; // so it stays as loud as it was
      let env = st.env || 0;
      for (let i = 0; i < frames; i += 32) {
        const to = Math.min(frames, i + 32);
        let peak = 0;
        for (let k = i * 2; k < to * 2; k++) peak = Math.max(peak, Math.abs(s[k]));
        env += (peak - env) * (peak > env ? 0.12 : 0.012);
        const swing = 0.5 - 0.5 * Math.cos(2 * Math.PI * p.speed * (t + i / FX_RATE));
        const x = p.kind === 'time' ? swing : Math.min(1, env * 2);
        runBiquad(s, i, to, biquad('bandpass', p.low * Math.pow(p.high / p.low, x), q), memory(st, 0));
      }
      st.env = env;
      for (let i = 0; i < frames * 2; i++) s[i] = dry[i] + (s[i] * gain - dry[i]) * (p.mix / 100);
    },
  },

  {
    type: 'chorus',
    kind: 'audio',
    group: 'Movement',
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
    type: 'phaser',
    kind: 'audio',
    group: 'Movement',
    name: 'Phaser',
    about: 'A soft swirl that passes through the sound',
    demo: { speed: 6, depth: 100, back: 85 },
    params: [
      num('speed', 'Speed', 0.4, [0.02, 10], 'Hz', { step: 0.01 }),
      num('depth', 'Depth', 70, [0, 100], '%'),
      num('stages', 'Notches', 3, [1, 6], '', { whole: true, step: 0.05 }),
      num('back', 'Feedback', 45, [0, 95], '%'),
      num('mix', 'Mix', 50, [0, 100], '%'),
    ],
    run(s, frames, p, st, t) {
      const mem = (st.mem ||= new Float64Array(24));
      const last = (st.last ||= [0, 0]);
      const n = p.stages * 2;
      for (let i = 0; i < frames; i++) {
        const a = 2 * Math.PI * p.speed * (t + i / FX_RATE);
        for (let ch = 0; ch < 2; ch++) {
          const hz = 700 * Math.pow(6, Math.sin(a + ch * 0.8) * (p.depth / 100));
          const w = Math.tan((Math.PI * hz) / FX_RATE);
          const k = (w - 1) / (w + 1);
          let x = s[2 * i + ch] + last[ch] * (p.back / 100);
          for (let m = ch * 12; m < ch * 12 + n; m++) {
            const y = k * x + mem[m];
            mem[m] = x - k * y;
            x = y;
          }
          last[ch] = x;
          s[2 * i + ch] += (x - s[2 * i + ch]) * (p.mix / 100);
        }
      }
    },
  },

  {
    type: 'tremble',
    kind: 'audio',
    group: 'Movement',
    name: 'Tremble',
    about: 'Quick swells in loudness, together or from ear to ear',
    demo: { speed: 9, depth: 95 },
    params: [
      num('speed', 'Speed', 5, [0.1, 30], 'Hz', { step: 0.1 }),
      num('depth', 'Depth', 65, [0, 100], '%'),
      num('hard', 'Hardness', 0, [0, 100], '%'),
      num('apart', 'Ear to ear', 0, [0, 100], '%'),
    ],
    run(s, frames, p, st, t) {
      const hard = 1 + (p.hard / 100) ** 2 * 20;
      for (let i = 0; i < frames; i++) {
        const a = 2 * Math.PI * p.speed * (t + i / FX_RATE);
        for (let ch = 0; ch < 2; ch++) {
          const wave = Math.tanh(Math.sin(a + ch * Math.PI * (p.apart / 100)) * hard) / Math.tanh(hard);
          s[2 * i + ch] *= 1 - (p.depth / 100) * (0.5 - 0.5 * wave);
        }
      }
    },
  },

  {
    type: 'wobble',
    kind: 'audio',
    group: 'Movement',
    name: 'Tape Wobble',
    about: 'Pitch that drifts and flutters like a worn cassette',
    demo: { drift: 100, flutter: 100 },
    params: [
      num('drift', 'Drift', 45, [0, 100], '%'),
      num('driftSpeed', 'Drift speed', 0.7, [0.05, 4], 'Hz'),
      num('flutter', 'Flutter', 25, [0, 100], '%'),
      num('flutterSpeed', 'Flutter speed', 7, [3, 20], 'Hz'),
      num('dull', 'Worn', 30, [0, 100], '%'),
    ],
    run(s, frames, p, st, t) {
      const line = (st.line ||= makeLine(8192));
      for (let i = 0; i < frames; i++) {
        const a = 2 * Math.PI * (t + i / FX_RATE);
        const slow = (Math.sin(a * p.driftSpeed) + 0.4 * Math.sin(a * p.driftSpeed * 2.3 + 1)) / p.driftSpeed;
        const fast = Math.sin(a * p.flutterSpeed) / p.flutterSpeed;
        const sway = (p.drift / 100) * 190 * slow + (p.flutter / 100) * 120 * fast;
        const back = Math.max(2, Math.min(8000, 400 + 270 / p.driftSpeed + sway));
        writeLine(line, s[2 * i], s[2 * i + 1]);
        for (let ch = 0; ch < 2; ch++) s[2 * i + ch] = readLine(line, ch, back);
        stepLine(line);
      }
      if (p.dull)
        runBiquad(s, 0, frames, biquad('lowpass', 20000 * Math.pow(0.15, p.dull / 100), 0.707), memory(st, 0));
    },
  },

  {
    type: 'orbit',
    kind: 'audio',
    group: 'Movement',
    name: 'Orbit',
    about: 'Circles around your head. Best on headphones',
    demo: { speed: 1.2, width: 100 },
    params: [
      num('speed', 'Speed', 0.12, [0.01, 4], 'Hz', { step: 0.01 }),
      num('width', 'Size', 85, [0, 100], '%'),
      num('behind', 'Behind you', 50, [0, 100], '%'),
      num('room', 'Room', 20, [0, 100], '%'),
      pick('way', 'Goes', '1', [
        ['1', 'Clockwise'],
        ['-1', 'Counterclockwise'],
      ]),
    ],
    run(s, frames, p, st, t) {
      const line = (st.line ||= makeLine(256));
      const low = (st.low ||= [0, 0]);
      const width = p.width / 100;
      for (let i = 0; i < frames; i++) {
        const a = 2 * Math.PI * p.speed * (t + i / FX_RATE) * +p.way;
        const side = Math.sin(a) * width;
        const back = (0.5 - 0.5 * Math.cos(a)) * (p.behind / 100);
        const mid = (s[2 * i] + s[2 * i + 1]) / 2;
        writeLine(line, s[2 * i] + (mid - s[2 * i]) * width, s[2 * i + 1] + (mid - s[2 * i + 1]) * width);
        if (p.room) reverbStep((st.reverb ||= {}), mid * 2, 0.45, 0.5);
        for (let ch = 0; ch < 2; ch++) {
          // The far ear hears it later, softer and duller; so does everything behind.
          const far = Math.max(0, ch ? -side : side);
          const x = readLine(line, ch, 1 + far * 30) * (1 - far * 0.72) * (1 - back * 0.25);
          low[ch] += (x - low[ch]) * (1 - 0.6 * far - 0.35 * back * (1 - far));
          s[2 * i + ch] = low[ch] + (p.room ? st.reverb.wet[ch] * (p.room / 100) * (0.5 + back * 0.5) : 0);
        }
        stepLine(line);
      }
    },
  },
];
