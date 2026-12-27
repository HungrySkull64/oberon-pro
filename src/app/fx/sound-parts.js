'use strict';
// What several sound effects and their tiles share: a filter's curve, noise and the
// controls for a beat.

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
