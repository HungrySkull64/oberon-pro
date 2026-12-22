'use strict';
// Sound effects that follow a beat or play with time. run() changes a block of
// interleaved stereo samples in place: samples, frames, params, state (kept between
// blocks) and media time in seconds. How these are written: catalog.js and sound.js.

const SOUND_RHYTHM_EFFECTS = [
  {
    type: 'pump',
    kind: 'audio',
    group: 'Rhythm',
    name: 'Pump',
    about: 'Ducks on every beat and swells back, like dance music',
    demo: { bpm: 300, depth: 100 },
    params: [
      bpmControl(),
      pick('part', 'Ducks every', '1', BEAT_PARTS),
      num('depth', 'Depth', 75, [0, 100], '%'),
      num('length', 'Comes back in', 70, [5, 100], '%'),
      num('curve', 'Curve', 50, [0, 100], '%'),
      beatStart(),
    ],
    run(s, frames, p, st, t) {
      const glide = glideOver(2);
      const curve = 0.5 * Math.pow(8, p.curve / 100);
      let g = st.g ?? 1;
      for (let i = 0; i < frames; i++) {
        const b = beatsAt(p, t + i / FX_RATE);
        const x = Math.min(1, (b - Math.floor(b)) / (p.length / 100));
        g += (1 - (p.depth / 100) * Math.pow(1 - x, curve) - g) * glide;
        s[2 * i] *= g;
        s[2 * i + 1] *= g;
      }
      st.g = g;
    },
  },

  {
    type: 'chop',
    kind: 'audio',
    group: 'Rhythm',
    name: 'Chop',
    about: 'Cuts sound on and off in time with a beat',
    demo: { bpm: 480 },
    params: [
      num('bpm', 'Beats a minute', 120, [30, 600], '', { step: 0.5 }),
      pick('part', 'Cuts every', '4', [
        ['1', 'Beat'],
        ['2', 'Half beat'],
        ['4', 'Quarter beat'],
        ['8', 'Eighth of a beat'],
      ]),
      num('open', 'Open for', 50, [1, 100], '%'),
      num('depth', 'Depth', 100, [0, 100], '%'),
      num('start', 'Start', 0, [0, 100], '%'),
    ],
    run(s, frames, p, st, t) {
      const rate = (p.bpm / 60) * +p.part;
      const glide = 1 - Math.exp(-1 / (0.0015 * FX_RATE)); // fast, but without a click
      let g = st.g ?? 1;
      for (let i = 0; i < frames; i++) {
        const x = (t + i / FX_RATE) * rate - p.start / 100;
        g += ((x - Math.floor(x) < p.open / 100 ? 1 : 1 - p.depth / 100) - g) * glide;
        s[2 * i] *= g;
        s[2 * i + 1] *= g;
      }
      st.g = g;
    },
  },

  {
    type: 'stutter',
    kind: 'audio',
    group: 'Rhythm',
    name: 'Stutter',
    about: 'Catches a slice and repeats it',
    demo: { bpm: 200, times: 4 },
    params: [
      bpmControl(),
      pick('part', 'Slice', '4', BEAT_PARTS.slice(2)),
      num('times', 'Plays it', 4, [2, 16], 'times', { whole: true, step: 0.1 }),
      num('fade', 'Fades', 0, [0, 100], '%'),
      num('mix', 'Mix', 100, [0, 100], '%'),
      beatStart(),
    ],
    run(s, frames, p, st, t) {
      const slice = (st.slice ||= new Float32Array(FX_RATE * 8));
      // Counted in whole samples from where each round of repeats starts.
      const unit = Math.min(slice.length / 2, (60 * FX_RATE) / (p.bpm * +p.part));
      const size = Math.floor(unit);
      const from = Math.round(t * FX_RATE);
      const offset = (p.start / 100) * unit;
      const edge = Math.min(144, size / 4); // 3 ms, so the joins don't click
      for (let i = 0; i < frames; i++) {
        const round = Math.floor((from + i - offset) / (unit * p.times));
        const passed = from + i - Math.ceil(round * unit * p.times + offset);
        const nth = Math.min(p.times - 1, Math.floor(passed / size));
        const at = Math.min(size - 1, passed - nth * size);
        if (nth === 0) {
          // The first time it plays as it is, and is remembered.
          if (at === 0) st.caught = round;
          slice[2 * at] = s[2 * i];
          slice[2 * at + 1] = s[2 * i + 1];
        } else if (st.caught === round) {
          const g = Math.min(1, at / edge, (size - at) / edge) * Math.pow(1 - p.fade / 100, nth);
          for (let ch = 0; ch < 2; ch++) s[2 * i + ch] += (slice[2 * at + ch] * g - s[2 * i + ch]) * (p.mix / 100);
        }
      }
    },
  },

  {
    type: 'backwards',
    kind: 'audio',
    group: 'Rhythm',
    name: 'Backwards Bits',
    about: 'Plays the sound in short pieces, each one backwards',
    demo: { length: 250 },
    params: [num('length', 'Piece', 300, [40, 2000], 'ms'), num('mix', 'Mix', 100, [0, 100], '%')],
    run(s, frames, p, st, t) {
      const line = (st.line ||= makeLine(FX_RATE * 4 + 8));
      const size = Math.round((p.length / 1000) * FX_RATE);
      const from = Math.round(t * FX_RATE);
      const edge = Math.min(240, size / 4);
      for (let i = 0; i < frames; i++) {
        writeLine(line, s[2 * i], s[2 * i + 1]);
        // Going back two samples for every one that passes plays the last piece in reverse.
        const at = (((from + i) % size) + size) % size;
        const g = Math.min(1, at / edge, (size - at) / edge);
        for (let ch = 0; ch < 2; ch++)
          s[2 * i + ch] += (readLine(line, ch, 2 * at) * g - s[2 * i + ch]) * (p.mix / 100);
        stepLine(line);
      }
    },
  },

  {
    type: 'tapestop',
    kind: 'audio',
    group: 'Rhythm',
    name: 'Tape Stop',
    about: 'Winds down like a record being stopped. Drag its curve to change when and how fast',
    demo: { speed: 55 },
    added: {
      speed: [
        [0, 100],
        [1.2, 0],
      ],
    }, // keyframes it comes with: seconds after the playhead, value
    params: [num('speed', 'Speed', 100, [0, 100], '%')],
    run(s, frames, p, st) {
      const line = (st.line ||= makeLine(FX_RATE * 12));
      const speed = p.speed / 100;
      const glide = glideOver(8);
      let behind = st.behind || 0;
      let loud = st.loud ?? 1;
      for (let i = 0; i < frames; i++) {
        writeLine(line, s[2 * i], s[2 * i + 1]);
        behind = Math.min(line.n - 4, behind + 1 - speed);
        loud += (Math.min(1, speed * 5) - loud) * glide;
        // Back at full speed: fade out, catch up, and fade in again.
        if (speed > 0.999 && behind > 1) {
          loud += (0 - loud) * glide * 4;
          if (loud < 0.02) behind = 0;
        }
        for (let ch = 0; ch < 2; ch++) s[2 * i + ch] = readLine(line, ch, behind) * loud;
        stepLine(line);
      }
      st.behind = behind;
      st.loud = loud;
    },
  },
];
