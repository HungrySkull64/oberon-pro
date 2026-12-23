'use strict';
// Sound taken apart into its pitches, changed, and put together again. No page
// elements here (test/rescue.test.js). Pieces of SPECTRUM samples overlap by three
// quarters, so what comes out is exactly that many samples late; effects made with
// this say so in `delay` (see sound.js).

const SPECTRUM = 2048;
const SPECTRUM_HOP = SPECTRUM / 4;
const HALF = SPECTRUM / 2;
const pitchOfBin = (k) => (k * FX_RATE) / SPECTRUM;
// Rises and falls smoothly; used both ways, the overlapping pieces add up to 2.
const spectrumWindow = Float64Array.from({ length: SPECTRUM }, (_, i) => Math.sin((Math.PI * i) / SPECTRUM));
// Makes a tone at full volume in both ears measure 1.
const SPECTRUM_UNIT = 2 * Math.pow(SPECTRUM / Math.PI, 2) * 2;

const fftPlan = (() => {
  const cos = new Float64Array(HALF);
  const sin = new Float64Array(HALF);
  for (let i = 0; i < HALF; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / SPECTRUM);
    sin[i] = Math.sin((2 * Math.PI * i) / SPECTRUM);
  }
  const bits = Math.log2(SPECTRUM);
  const swap = Uint16Array.from({ length: SPECTRUM }, (_, i) => {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    return r;
  });
  return { cos, sin, swap };
})();

// Fourier transform in place; way 1 there, -1 back (not divided by the length).
function fourier(re, im, way) {
  const { cos, sin, swap } = fftPlan;
  const n = re.length;
  for (let i = 0; i < n; i++) {
    const j = swap[i];
    if (j <= i) continue;
    const x = re[i];
    const y = im[i];
    re[i] = re[j];
    im[i] = im[j];
    re[j] = x;
    im[j] = y;
  }
  for (let half = 1; half < n; half *= 2) {
    const step = n / (2 * half);
    for (let k = 0; k < half; k++) {
      const c = cos[k * step];
      const s = -way * sin[k * step];
      for (let a = k; a < n; a += 2 * half) {
        const b = a + half;
        const x = re[b] * c - im[b] * s;
        const y = re[b] * s + im[b] * c;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}

// How strong each pitch is in one piece, both ears together. Left and right go
// through one transform, as its real and imaginary halves.
function spectrumPowers(re, im, power) {
  for (let k = 0; k <= HALF; k++) {
    const m = (SPECTRUM - k) % SPECTRUM;
    power[k] = (re[k] * re[k] + im[k] * im[k] + re[m] * re[m] + im[m] * im[m]) / SPECTRUM_UNIT;
  }
}

const newSpectrumRun = () => ({
  l: new Float64Array(SPECTRUM),
  r: new Float64Array(SPECTRUM),
  outL: new Float64Array(SPECTRUM),
  outR: new Float64Array(SPECTRUM),
  re: new Float64Array(SPECTRUM),
  im: new Float64Array(SPECTRUM),
  power: new Float64Array(HALF + 1),
  gain: new Float64Array(HALF + 1),
  at: 0,
  fresh: 0,
});

// Runs sound through changing gains: setGains(power, gain, i) is called for every
// piece, once sample frame i of s has completed it, and says how much of each pitch stays.
function spectrumRun(st, s, frames, setGains) {
  const x = (st.spectrum ||= newSpectrumRun());
  for (let i = 0; i < frames; i++) {
    const at = x.at;
    x.l[at] = s[2 * i];
    x.r[at] = s[2 * i + 1];
    s[2 * i] = x.outL[at];
    s[2 * i + 1] = x.outR[at];
    x.outL[at] = x.outR[at] = 0;
    x.at = (at + 1) % SPECTRUM;
    if (++x.fresh === SPECTRUM_HOP) {
      x.fresh = 0;
      spectrumPiece(x, setGains, i);
    }
  }
}

function spectrumPiece(x, setGains, i) {
  const { re, im, power, gain } = x;
  for (let j = 0; j < SPECTRUM; j++) {
    const from = (x.at + j) % SPECTRUM;
    re[j] = x.l[from] * spectrumWindow[j];
    im[j] = x.r[from] * spectrumWindow[j];
  }
  fourier(re, im, 1);
  spectrumPowers(re, im, power);
  setGains(power, gain, i);
  for (let k = 0; k < SPECTRUM; k++) {
    const g = gain[k <= HALF ? k : SPECTRUM - k];
    re[k] *= g;
    im[k] *= g;
  }
  fourier(re, im, -1);
  for (let j = 0; j < SPECTRUM; j++) {
    const to = (x.at + j) % SPECTRUM;
    const w = spectrumWindow[j] / (2 * SPECTRUM);
    x.outL[to] += re[j] * w;
    x.outR[to] += im[j] * w;
  }
}

// ---------- A noise's sound, in few numbers ----------

const NOISE_BANDS = 48;
const NOISE_LOW = 40; // Hz; the bands go from here up, each a little wider
const bandOfPitch = (hz) =>
  Math.max(0, (Math.log(Math.max(hz, 1) / NOISE_LOW) / Math.log(FX_RATE / 2 / NOISE_LOW)) * (NOISE_BANDS - 1));
const bandOfBin = Float64Array.from({ length: HALF + 1 }, (_, k) => bandOfPitch(pitchOfBin(k)));

// Averages powers into bands, in dB; and spreads them out over every pitch again.
function toBands(power) {
  const bands = [];
  for (let b = 0; b < NOISE_BANDS; b++) {
    let sum = 0;
    let n = 0;
    for (let k = 1; k <= HALF; k++) {
      const near = Math.max(0, 1 - Math.abs(bandOfBin[k] - b));
      sum += power[k] * near;
      n += near;
    }
    bands.push(n ? 10 * Math.log10(sum / n + 1e-14) : null);
  }
  // The lowest bands are narrower than one pitch step: take the next one up.
  for (let b = NOISE_BANDS - 1; b >= 0; b--) bands[b] = Math.round((bands[b] ?? bands[b + 1]) * 10) / 10;
  return bands;
}
function fromBands(bands) {
  const power = new Float64Array(HALF + 1);
  for (let k = 0; k <= HALF; k++) {
    const b = Math.min(NOISE_BANDS - 2, Math.floor(bandOfBin[k]));
    const db = bands[b] + (bands[b + 1] - bands[b]) * (bandOfBin[k] - b);
    power[k] = Math.pow(10, db / 10);
  }
  return power;
}
