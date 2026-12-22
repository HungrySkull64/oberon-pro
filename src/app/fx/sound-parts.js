'use strict';
// Bigger building blocks that several sound effects share: a reverb, a pitch
// shifter, noise, beats and one-pole smoothing. The basics are in sound.js.

// How much a filter turns a pitch up or down, in dB (for drawing its curve).
function biquadDb(f, hz) {
  const w = (2 * Math.PI * hz) / FX_RATE;
  const size = (b0, b1, b2) => {
    const re = b0 + b1 * Math.cos(w) + b2 * Math.cos(2 * w);
    const im = b1 * Math.sin(w) + b2 * Math.sin(2 * w);
    return re * re + im * im;
  };
  return 10 * Math.log10(Math.max(1e-12, size(f.b0, f.b1, f.b2) / size(1, f.a1, f.a2)));
}

// How far a smoothed value moves each sample to cover most of a change in `ms`.
const glideOver = (ms) => 1 - Math.exp(-1000 / (ms * FX_RATE));

// Random, but the same for the same moment, so the export sounds like the preview.
function noiseAt(n, seed = 0) {
  let x = Math.imul((n | 0) ^ Math.imul(seed + 1, 0x9e3779b1), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 2147483648 - 1;
}

// Beats: how a beat can be divided, and the controls for effects that follow one.
const BEAT_PARTS = [
  ['0.25', '4 beats'],
  ['0.5', '2 beats'],
  ['1', 'Beat'],
  ['2', 'Half beat'],
  ['4', 'Quarter beat'],
  ['8', 'Eighth of a beat'],
];
const bpmControl = () => num('bpm', 'Beats a minute', 120, [30, 300], '', { step: 0.5, soft: true, floor: 1 });
const beatStart = () => num('start', 'Beat starts', 0, [0, 100], '%');
// Beats gone by at media time t, in parts of a beat.
const beatsAt = (p, t) => ((t * p.bpm) / 60) * +p.part - p.start / 100;

// ---------- Reverb ----------

// Freeverb's comb and all-pass lengths, stretched from 44.1 to 48 kHz.
const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map((n) => Math.round((n * 48) / 44.1));
const ALLPASS = [556, 441, 341, 225].map((n) => Math.round((n * 48) / 44.1));
const SPREAD = 25;

// Reverb in the style of Freeverb (public domain): eight combs, four all-passes a
// side. Takes one sample and leaves the room's answer in st.wet.
function reverbStep(st, input, size, damp) {
  if (!st.sides) {
    st.wet = [0, 0];
    st.sides = [0, SPREAD].map((extra) => ({
      combs: COMBS.map((n) => ({ b: new Float32Array(n + extra), i: 0, low: 0 })),
      passes: ALLPASS.map((n) => ({ b: new Float32Array(n + extra), i: 0 })),
    }));
  }
  const back = 0.7 + 0.28 * size;
  for (let ch = 0; ch < 2; ch++) {
    let out = 0;
    for (const c of st.sides[ch].combs) {
      const y = c.b[c.i];
      c.low = y * (1 - damp) + c.low * damp;
      c.b[c.i] = input * 0.03 + c.low * back;
      if (++c.i === c.b.length) c.i = 0;
      out += y;
    }
    for (const a of st.sides[ch].passes) {
      const y = a.b[a.i];
      a.b[a.i] = out + y * 0.5;
      out = y - out;
      if (++a.i === a.b.length) a.i = 0;
    }
    st.wet[ch] = out;
  }
}

// ---------- Pitch ----------

// Moves a pitch shifter's place (0..1) on by one sample, for `shift` semitones.
function pitchStep(at, shift, size) {
  const next = at + (1 - Math.pow(2, shift / 12)) / size;
  return next - Math.floor(next);
}
// Reads a delay line at that place: two readers run through a short stretch of
// sound at the new speed, each silent as it jumps back to the start.
function pitchRead(line, ch, at, size) {
  const other = at < 0.5 ? at + 0.5 : at - 0.5;
  const loud = Math.sin(Math.PI * at) ** 2;
  return readLine(line, ch, 1 + at * size) * loud + readLine(line, ch, 1 + other * size) * (1 - loud);
}
