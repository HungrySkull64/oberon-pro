'use strict';
// Listens to pieces of a recording and says what is wrong with it. No page elements
// here (test/rescue.test.js); reading a clip and using the answer is in tune.js.

const QUIET_SHARE = 0.12; // this part of a recording, its quietest, is taken to be noise only

// pieces: stretches of interleaved stereo sound. Returns null for silence, or
//   noise     what the noise sounds like (toBands), or null if it has none
//   quiet, voice   dB: how loud the noise is, and the voice (or whatever is recorded)
//   hum       50 or 60 for mains hum at that pitch, else 0
//   wind      0..100
//   top       how high the wave goes before it is cut off, or 0 if it isn't
function checkSound(pieces) {
  const heard = pieces.flatMap(spectrumOfPiece).filter((p) => p.db > -95);
  if (heard.length < 12) return null;
  const byLoudness = [...heard].sort((a, b) => a.db - b.db);
  const still = byLoudness.slice(0, Math.max(6, Math.floor(heard.length * QUIET_SHARE)));
  const noise = averagePower(still);
  const loud = byLoudness.slice(Math.floor(heard.length * 0.7));
  const hum = findHum(pieces);
  const mean = (list) => 10 * Math.log10(list.reduce((sum, p) => sum + Math.pow(10, p.db / 10), 0) / list.length);
  return {
    noise: toBands(noise),
    quiet: mean(still),
    voice: mean(loud),
    hum,
    wind: windiness(heard, hum),
    top: cutOffTop(pieces),
  };
}

// The powers of every pitch, a piece at a time, and how loud it was above the rumble.
function spectrumOfPiece(s) {
  const out = [];
  const re = new Float64Array(SPECTRUM);
  const im = new Float64Array(SPECTRUM);
  for (let from = 0; from + SPECTRUM <= s.length / 2; from += SPECTRUM) {
    for (let j = 0; j < SPECTRUM; j++) {
      re[j] = s[2 * (from + j)] * spectrumWindow[j];
      im[j] = s[2 * (from + j) + 1] * spectrumWindow[j];
    }
    fourier(re, im, 1);
    const power = new Float64Array(HALF + 1);
    spectrumPowers(re, im, power);
    let sum = 1e-14;
    for (let k = 5; k <= HALF; k++) sum += power[k];
    out.push({ power, db: 10 * Math.log10(sum) });
  }
  return out;
}

function averagePower(list) {
  const sum = new Float64Array(HALF + 1);
  for (const { power } of list) for (let k = 0; k <= HALF; k++) sum[k] += power[k] / list.length;
  return sum;
}

// How much louder it often is below 70 Hz than where voices are. Next to a hum, only
// the very deepest part can tell.
function windiness(heard, hum) {
  const deep = (power) => (hum ? 3 * power[1] : power[1] + power[2] + power[3]);
  const over = heard.map(({ power, db }) => 10 * Math.log10(deep(power) + 1e-14) - db).sort((a, b) => a - b);
  const often = over[Math.floor(over.length * 0.85)];
  return Math.round(Math.max(0, Math.min(100, 40 + often * 5)) / 5) * 5;
}

// ---------- Hum ----------

// How strong one exact pitch is over half a second or more.
function pitchPower(mono, hz) {
  let re = 0;
  let im = 0;
  for (let i = 0; i < mono.length; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / mono.length);
    const a = (2 * Math.PI * hz * i) / FX_RATE;
    re += mono[i] * w * Math.cos(a);
    im += mono[i] * w * Math.sin(a);
  }
  return (re * re + im * im) / (mono.length * mono.length);
}

// Mains hum is 50 or 60 Hz and its multiples, standing clear of the pitches beside
// them all the time.
function findHum(pieces) {
  const parts = pieces
    .filter((s) => s.length >= 2 * FX_RATE)
    .slice(0, 5)
    .map((s) => Float32Array.from({ length: FX_RATE }, (_, i) => (s[2 * i] + s[2 * i + 1]) / 2));
  if (!parts.length) return 0;
  const clear = (hz) => {
    const at = (x) => parts.map((p) => pitchPower(p, x)).sort((a, b) => a - b)[Math.floor((parts.length - 1) / 2)];
    const beside = (at(hz - 7) + at(hz + 7)) / 2;
    return Math.min(30, Math.max(0, 10 * Math.log10((at(hz) + 1e-14) / (beside + 1e-14))));
  };
  const score = (base) => [1, 2, 3, 5].reduce((sum, n) => sum + clear(base * n), 0) / 4;
  const [at50, at60] = [score(50), score(60)];
  if (Math.max(at50, at60) < 12) return 0;
  return at50 > at60 ? 50 : 60;
}

// ---------- Cut-off tops ----------

// A level set too high leaves many samples crowded right below one height.
function cutOffTop(pieces) {
  let top = 0;
  for (const s of pieces) for (const v of s) top = Math.max(top, Math.abs(v));
  if (top < 0.1) return 0;
  let crowd = 0;
  let below = 0;
  for (const s of pieces)
    for (const v of s) {
      const x = Math.abs(v) / top;
      if (x > 0.96) crowd++;
      else if (x > 0.88) below++;
    }
  return crowd > 40 && crowd > below * 1.5 ? top * 0.985 : 0;
}
