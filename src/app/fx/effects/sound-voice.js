'use strict';
// Sound effects made for voices, though they work on anything. run() changes a block
// of interleaved stereo samples in place: samples, frames, params, state (kept between
// blocks) and media time in seconds. How these are written: catalog.js and sound.js.

// Where the mouth rings for each vowel (three peaks, in Hz), and how strongly.
const VOWELS = [
  [730, 1090, 2440],
  [530, 1840, 2480],
  [270, 2290, 3010],
  [570, 840, 2410],
  [300, 870, 2240],
];
const VOWEL_GAIN = [1, 0.7, 0.35];

// Speakers: cut below, cut above, how hard it is pushed, where it honks, hiss.
const SPEAKERS = {
  radio: [180, 5200, 2, 1400, 0.004],
  megaphone: [500, 3800, 9, 1900, 0.002],
  walkie: [450, 2600, 14, 1200, 0.02],
  laptop: [380, 9000, 1.5, 2600, 0],
  tannoy: [320, 3200, 4, 900, 0.006],
};

const SYNTH_BANDS = 14;

const SOUND_VOICE_EFFECTS = [
  {
    type: 'pitch',
    kind: 'audio',
    group: 'Voice',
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
      const line = (st.line ||= makeLine(16384));
      const size = 1024 + (p.smooth / 100) * 4096;
      let at = st.at || 0;
      for (let i = 0; i < frames; i++) {
        writeLine(line, s[2 * i], s[2 * i + 1]);
        at = pitchStep(at, p.shift + p.fine / 100, size);
        for (let ch = 0; ch < 2; ch++) s[2 * i + ch] += (pitchRead(line, ch, at, size) - s[2 * i + ch]) * (p.mix / 100);
        stepLine(line);
      }
      st.at = at;
    },
  },

  {
    type: 'harmony',
    kind: 'audio',
    group: 'Voice',
    name: 'Harmony',
    about: 'Two extra voices singing along',
    demo: { one: 12, two: -12, level: 100 },
    params: [
      num('one', 'First voice', 4, [-24, 24], 'st', { whole: true }),
      num('two', 'Second voice', 7, [-24, 24], 'st', { whole: true }),
      num('level', 'Voices', 60, [0, 100], '%'),
      num('dry', 'Original', 100, [0, 100], '%'),
      num('spread', 'Apart', 60, [0, 100], '%'),
    ],
    run(s, frames, p, st) {
      const line = (st.line ||= makeLine(8192));
      const at = (st.at ||= [0, 0.3]);
      const size = 3000;
      const far = 1 - p.spread / 100;
      for (let i = 0; i < frames; i++) {
        const mid = (s[2 * i] + s[2 * i + 1]) / 2;
        writeLine(line, mid, mid);
        at[0] = pitchStep(at[0], p.one, size);
        at[1] = pitchStep(at[1], p.two, size);
        const a = (pitchRead(line, 0, at[0], size) * p.level) / 100;
        const b = (pitchRead(line, 0, at[1], size) * p.level) / 100;
        s[2 * i] = (s[2 * i] * p.dry) / 100 + a + b * far;
        s[2 * i + 1] = (s[2 * i + 1] * p.dry) / 100 + a * far + b;
        stepLine(line);
      }
    },
  },

  {
    type: 'talk',
    kind: 'audio',
    group: 'Voice',
    name: 'Talking Box',
    about: 'Makes anything say "ah, eh, ee, oh, oo"',
    demo: { vowel: 40, amount: 100 },
    params: [
      num('vowel', 'Vowel', 0, [0, 100], '%'),
      num('move', 'Moves', 60, [0, 100], '%'),
      num('speed', 'Speed', 1.2, [0.05, 12], 'Hz'),
      num('sharp', 'Sharpness', 50, [0, 100], '%'),
      num('amount', 'Mix', 90, [0, 100], '%'),
    ],
    run(s, frames, p, st, t) {
      const dry = s.slice(0, frames * 2);
      const wet = new Float32Array(frames * 2);
      const part = new Float32Array(frames * 2);
      for (let k = 0; k < 3; k++) {
        part.set(dry);
        for (let i = 0; i < frames; i += 64) {
          const sway = (0.5 - 0.5 * Math.cos(2 * Math.PI * p.speed * (t + i / FX_RATE))) * p.move;
          const x = (Math.min(100, p.vowel + sway) / 100) * (VOWELS.length - 1);
          const n = Math.min(VOWELS.length - 2, Math.floor(x));
          const hz = VOWELS[n][k] + (VOWELS[n + 1][k] - VOWELS[n][k]) * (x - n);
          runBiquad(part, i, Math.min(frames, i + 64), biquad('bandpass', hz, 3 + p.sharp / 8), memory(st, k));
        }
        for (let i = 0; i < frames * 2; i++) wet[i] += part[i] * VOWEL_GAIN[k] * (1.6 + p.sharp / 40);
      }
      for (let i = 0; i < frames * 2; i++) s[i] = dry[i] + (wet[i] - dry[i]) * (p.amount / 100);
    },
  },

  {
    type: 'synthvoice',
    kind: 'audio',
    group: 'Voice',
    name: 'Voice Synth',
    about: 'Speaks through a synthesizer: robots, choirs and whispers',
    params: [
      pick('voice', 'Voice', 'saw', [
        ['saw', 'Synth'],
        ['chord', 'Synth chord'],
        ['whisper', 'Whisper'],
      ]),
      num('note', 'Note', 110, [40, 880], 'Hz', { step: 1 }),
      num('crisp', 'Crispness', 50, [0, 100], '%'),
      num('mix', 'Mix', 100, [0, 100], '%'),
    ],
    run(s, frames, p, st, t) {
      const from = Math.round(t * FX_RATE);
      const chord = p.voice === 'chord' ? [1, 1.26, 1.498] : [1, 1.005];
      const phase = (st.phase ||= [0, 0, 0]);
      const voice = new Float32Array(frames); // what is said
      const tone = new Float32Array(frames); // what says it
      for (let i = 0; i < frames; i++) {
        voice[i] = (s[2 * i] + s[2 * i + 1]) / 2;
        if (p.voice === 'whisper') {
          tone[i] = noiseAt(from + i, 5) * 0.8;
          continue;
        }
        chord.forEach((ratio, k) => {
          phase[k] = (phase[k] + (p.note * ratio) / FX_RATE) % 1;
          tone[i] += (phase[k] * 2 - 1) * 0.2;
        });
        tone[i] += noiseAt(from + i, 5) * 0.05 * (p.crisp / 100); // for s and t
      }
      const wet = new Float32Array(frames);
      const env = (st.env ||= new Float64Array(SYNTH_BANDS));
      for (let b = 0; b < SYNTH_BANDS; b++) synthBand(b, { voice, tone, wet, env, st, p });
      for (let i = 0; i < frames; i++) {
        for (let ch = 0; ch < 2; ch++) s[2 * i + ch] += (wet[i] - s[2 * i + ch]) * (p.mix / 100);
      }
    },
  },

  {
    type: 'ring',
    kind: 'audio',
    group: 'Voice',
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

  {
    type: 'deess',
    kind: 'audio',
    group: 'Voice',
    name: 'Soft S',
    about: 'Tames sharp s and t sounds',
    demo: { amount: 100, from: -50 },
    params: [
      num('amount', 'Amount', 60, [0, 100], '%'),
      num('from', 'Starts at', -32, [-60, 0], 'dB'),
      num('freq', 'Above', 5500, [2000, 12000], 'Hz', { step: 10 }),
    ],
    run(s, frames, p, st) {
      const top = s.slice(0, frames * 2);
      runBiquad(top, 0, frames, biquad('highpass', p.freq, 0.707), memory(st, 0));
      const from = dbGain(p.from);
      const up = glideOver(1);
      const down = glideOver(60);
      let env = st.env || 0;
      for (let i = 0; i < frames; i++) {
        const now = Math.max(Math.abs(top[2 * i]), Math.abs(top[2 * i + 1]));
        env += (now - env) * (now > env ? up : down);
        const cut = env > from ? (1 - from / env) * (p.amount / 100) : 0;
        s[2 * i] -= top[2 * i] * cut;
        s[2 * i + 1] -= top[2 * i + 1] * cut;
      }
      st.env = env;
    },
  },

  {
    type: 'middle',
    kind: 'audio',
    group: 'Voice',
    name: 'Vocal Cut',
    about: 'Turns the singer down in a stereo song, or keeps mostly the singer',
    demo: { keep: 'middle' },
    params: [
      pick('keep', 'Keep', 'sides', [
        ['sides', 'The music'],
        ['middle', 'The voice'],
      ]),
      num('amount', 'Amount', 100, [0, 100], '%'),
      num('bass', 'Leave bass below', 160, [20, 600], 'Hz', { step: 1 }),
    ],
    run(s, frames, p, st) {
      const k = p.amount / 100;
      const low = new Float32Array(frames * 2);
      for (let i = 0; i < frames; i++) low[2 * i] = (s[2 * i] + s[2 * i + 1]) / 2;
      runBiquad(low, 0, frames, biquad('lowpass', p.bass, 0.707), memory(st, 0));
      for (let i = 0; i < frames; i++) {
        const mid = (s[2 * i] + s[2 * i + 1]) / 2;
        const side = (s[2 * i] - s[2 * i + 1]) / 2;
        // Bass is nearly always in the middle, so it is put back or taken out by itself.
        const centre = p.keep === 'sides' ? mid * (1 - k) + low[2 * i] * k : mid - low[2 * i] * k;
        const edge = p.keep === 'sides' ? side : side * (1 - k);
        s[2 * i] = centre + edge;
        s[2 * i + 1] = centre - edge;
      }
    },
  },

  {
    type: 'phone',
    kind: 'audio',
    group: 'Voice',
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
    type: 'speaker',
    kind: 'audio',
    group: 'Voice',
    name: 'Speaker',
    about: 'Heard through a radio, megaphone, walkie-talkie and more',
    demo: { kind: 'walkie' },
    params: [
      pick('kind', 'Through a', 'radio', [
        ['radio', 'Radio'],
        ['megaphone', 'Megaphone'],
        ['walkie', 'Walkie-talkie'],
        ['laptop', 'Laptop'],
        ['tannoy', 'Station speaker'],
      ]),
      num('push', 'Pushed', 50, [0, 100], '%'),
      num('noise', 'Hiss', 50, [0, 200], '%'),
      num('mix', 'Mix', 100, [0, 100], '%'),
    ],
    run(s, frames, p, st, t) {
      const [low, high, drive, honk, hiss] = SPEAKERS[p.kind];
      const from = Math.round(t * FX_RATE);
      const push = 1 + drive * (p.push / 50);
      const wet = new Float32Array(frames * 2);
      for (let i = 0; i < frames; i++) wet[2 * i] = wet[2 * i + 1] = (s[2 * i] + s[2 * i + 1]) / 2;
      for (let n = 0; n < 2; n++) runBiquad(wet, 0, frames, biquad('highpass', low, 0.8), memory(st, n));
      runBiquad(wet, 0, frames, biquad('peak', honk, 1.4, 9), memory(st, 2));
      for (let i = 0; i < frames * 2; i++) {
        wet[i] =
          (Math.tanh(wet[i] * push) / Math.sqrt(push)) * 1.2 + noiseAt(from + (i >> 1), 4) * hiss * (p.noise / 50);
      }
      for (let n = 0; n < 2; n++) runBiquad(wet, 0, frames, biquad('lowpass', high, 0.8), memory(st, 3 + n));
      for (let i = 0; i < frames * 2; i++) s[i] += (wet[i] - s[i]) * (p.mix / 100);
    },
  },
];

// One band of the voice synth: the tone is let through as loudly as the voice is there.
function synthBand(b, { voice, tone, wet, env, st, p }) {
  const hz = 120 * Math.pow(70, b / (SYNTH_BANDS - 1));
  const f = biquad('bandpass', hz, 4.5);
  const [mv, mt] = ((st.bands ||= [])[b] ||= [new Float64Array(2), new Float64Array(2)]);
  const lift = 9 * Math.pow(10, (b / SYNTH_BANDS) * (0.3 + p.crisp / 100));
  const up = glideOver(4);
  const down = glideOver(28);
  const pass = (x, m) => {
    const y = f.b0 * x + m[0];
    m[0] = -f.a1 * y + m[1];
    m[1] = f.b2 * x - f.a2 * y;
    return y;
  };
  for (let i = 0; i < wet.length; i++) {
    const now = Math.abs(pass(voice[i], mv));
    env[b] += (now - env[b]) * (now > env[b] ? up : down);
    wet[i] += pass(tone[i], mt) * env[b] * lift;
  }
}
