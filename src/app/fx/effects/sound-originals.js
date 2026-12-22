'use strict';
// Sound effects of our own. run() changes a block of interleaved stereo samples in
// place: samples, frames, params, state (kept between blocks) and media time in
// seconds. How these are written: catalog.js and sound.js.

const SOUND_ORIGINAL_EFFECTS = [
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

  {
    type: 'whirlpool',
    kind: 'audio',
    group: 'Wave Cut Originals',
    name: 'Whirlpool',
    about: 'Echoes that spin around you and climb or sink with every turn',
    demo: { time: 90, repeat: 85, mix: 80 },
    params: [
      num('time', 'Turn', 240, [40, 1200], 'ms'),
      num('repeat', 'Pull', 65, [0, 95], '%'),
      num('climb', 'Climbs', -2, [-12, 12], 'st'),
      num('spin', 'Spin', 80, [0, 100], '%'),
      num('mix', 'Mix', 50, [0, 100], '%'),
    ],
    run(s, frames, p, st, t) {
      const line = (st.line ||= makeLine(FX_RATE * 2));
      const turn = (st.turn ||= makeLine(8192));
      const size = 2400;
      const delay = Math.max(1, (p.time / 1000) * FX_RATE - size / 2);
      let at = st.at || 0;
      for (let i = 0; i < frames; i++) {
        writeLine(turn, readLine(line, 0, delay), readLine(line, 1, delay));
        at = pitchStep(at, p.climb, size);
        const l = pitchRead(turn, 0, at, size);
        const r = pitchRead(turn, 1, at, size);
        stepLine(turn);
        const a = (2 * Math.PI * (t + i / FX_RATE) * 250) / p.time;
        const side = Math.sin(a) * (p.spin / 100);
        const wl = l * Math.min(1, 1 - side) + r * Math.max(0, -side) * 0.6;
        const wr = r * Math.min(1, 1 + side) + l * Math.max(0, side) * 0.6;
        writeLine(line, s[2 * i] + Math.tanh((wl * p.repeat) / 100), s[2 * i + 1] + Math.tanh((wr * p.repeat) / 100));
        stepLine(line);
        s[2 * i] += (wl * p.mix) / 100;
        s[2 * i + 1] += (wr * p.mix) / 100;
      }
      st.at = at;
    },
  },

  {
    type: 'siren',
    kind: 'audio',
    group: 'Wave Cut Originals',
    name: 'Siren Song',
    about: 'A huge reverb that sings back an octave higher',
    demo: { sing: 90, mix: 90 },
    params: [
      num('size', 'Size', 85, [0, 100], '%'),
      num('sing', 'Sings', 50, [0, 100], '%'),
      num('shift', 'Sings at', 12, [-12, 24], 'st', { whole: true }),
      num('soft', 'Softness', 35, [0, 100], '%'),
      num('mix', 'Mix', 45, [0, 100], '%'),
    ],
    run(s, frames, p, st) {
      const line = (st.line ||= makeLine(8192));
      const size = 4000;
      let at = st.at || 0;
      let sung = st.sung || 0;
      for (let i = 0; i < frames; i++) {
        reverbStep(st, s[2 * i] + s[2 * i + 1] + sung, p.size / 100, 0.8 * (p.soft / 100));
        writeLine(line, st.wet[0], st.wet[1]);
        at = pitchStep(at, p.shift, size);
        const up = pitchRead(line, 0, at, size) + pitchRead(line, 1, at, size);
        sung = Math.tanh(up) * (p.sing / 100) * 0.8;
        stepLine(line);
        for (let ch = 0; ch < 2; ch++) {
          const wet = st.wet[ch] + sung * 0.5;
          s[2 * i + ch] = s[2 * i + ch] * (1 - p.mix / 200) + (wet * p.mix) / 100;
        }
      }
      st.at = at;
      st.sung = sung;
    },
  },

  {
    type: 'shoreline',
    kind: 'audio',
    group: 'Wave Cut Originals',
    name: 'Shoreline',
    about: 'Waves break over the sound and pull it back out',
    demo: { waves: 90, speed: 2.5, pull: 90 },
    params: [
      num('waves', 'Waves', 45, [0, 100], '%'),
      num('speed', 'Speed', 0.14, [0.02, 4], 'Hz', { step: 0.01 }),
      num('pull', 'Pulls sound', 50, [0, 100], '%'),
      num('bright', 'Spray', 50, [0, 100], '%'),
    ],
    run(s, frames, p, st, t) {
      const from = Math.round(t * FX_RATE);
      const sea = new Float32Array(frames * 2);
      const swell = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        const x = ((((t + i / FX_RATE) * p.speed) % 1) + 1) % 1;
        // Rises slowly, breaks, then runs back down the beach.
        swell[i] = x < 0.45 ? (x / 0.45) ** 3 : Math.pow(1 - (x - 0.45) / 0.55, 1.6);
        for (let ch = 0; ch < 2; ch++) sea[2 * i + ch] = noiseAt(from + i, 7 + ch) * (0.06 + 0.94 * swell[i]);
      }
      for (let i = 0; i < frames; i += 64) {
        const hz = 300 + swell[i] * 9000 * (0.15 + 0.85 * (p.bright / 100));
        const to = Math.min(frames, i + 64);
        runBiquad(sea, i, to, biquad('lowpass', hz, 0.6), memory(st, 0));
        const under = 20000 * Math.pow(0.03, swell[i] * (p.pull / 100));
        runBiquad(s, i, to, biquad('lowpass', under, 0.707), memory(st, 1));
      }
      for (let i = 0; i < frames; i++) {
        const g = 1 - 0.55 * swell[i] * (p.pull / 100);
        for (let ch = 0; ch < 2; ch++) s[2 * i + ch] = s[2 * i + ch] * g + sea[2 * i + ch] * 0.35 * (p.waves / 100);
      }
    },
  },
];
