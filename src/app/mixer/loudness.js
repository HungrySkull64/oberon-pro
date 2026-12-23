'use strict';
// How loud something sounds to people, the way broadcasters and streaming services
// measure it: ITU-R BS.1770-4, in LUFS. Also the true peak, which counts what the wave
// does between two samples. No page elements here (test/loudness.test.js).

const LOUD_STEP = 0.1; // seconds a number is noted for
const LOUD_STEPS = 4; // of those in one measurement: 400 ms
const SHORT_STEPS = 30; // and in the "short" one: 3 s
const LOUD_GATE = -70; // LUFS: below this is silence
const LOUD_BELOW = -10; // LU: this far under the rest is a pause, and doesn't count

// The two filters that stand for how the head and the ears change a sound, at 48 kHz.
const K_WEIGHTING = [
  { b0: 1.53512485958697, b1: -2.69169618940638, b2: 1.19839281085285, a1: -1.69065929318241, a2: 0.73248077421585 },
  { b0: 1, b1: -2, b2: 1, a1: -1.99004745483398, a2: 0.99007225036621 },
];

const lufs = (power) => (power > 0 ? -0.691 + 10 * Math.log10(power) : -Infinity);

const newLoudness = () => ({ mem: K_WEIGHTING.map(() => new Float64Array(4)), sum: 0, frames: 0 });

// Listens to a piece of interleaved stereo sound. Calls note(power) for each LOUD_STEP
// that is complete: the left and right power added up.
function hearLoudness(st, s, note) {
  const weighted = s.slice();
  K_WEIGHTING.forEach((f, n) => runBiquad(weighted, 0, s.length / 2, f, st.mem[n]));
  const step = Math.round(LOUD_STEP * AUDIO_RATE);
  for (let i = 0; i < weighted.length; i += 2) {
    st.sum += weighted[i] * weighted[i] + weighted[i + 1] * weighted[i + 1];
    if (++st.frames < step) continue;
    note(st.sum / step);
    st.sum = st.frames = 0;
  }
}

// The mean of the `count` numbers up to and including number i. What isn't there yet
// counts as silence.
function recentPower(powers, i, count) {
  let sum = 0;
  for (let n = Math.max(0, i - count + 1); n <= i; n++) sum += powers[n] || 0;
  return sum / count;
}

// The loudness of it all, pauses left out, or -Infinity for silence.
function wholeLoudness(powers) {
  const pieces = [];
  for (let i = LOUD_STEPS - 1; i < powers.length; i++) pieces.push(recentPower(powers, i, LOUD_STEPS));
  const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
  const heard = pieces.filter((p) => lufs(p) > LOUD_GATE);
  const gate = lufs(mean(heard)) + LOUD_BELOW;
  return lufs(mean(heard.filter((p) => lufs(p) > gate)));
}

// How far apart the quiet and the loud parts are, in LU (EBU Tech 3342).
function loudnessRange(powers) {
  const pieces = [];
  for (let i = SHORT_STEPS - 1; i < powers.length; i++) pieces.push(recentPower(powers, i, SHORT_STEPS));
  const heard = pieces.filter((p) => lufs(p) > LOUD_GATE);
  const gate = lufs(heard.reduce((a, b) => a + b, 0) / (heard.length || 1)) - 20;
  const loud = heard
    .map(lufs)
    .filter((x) => x > gate)
    .sort((a, b) => a - b);
  const at = (share) => loud[Math.round((loud.length - 1) * share)];
  return loud.length ? at(0.95) - at(0.1) : 0;
}

// ---------- True peak ----------

const PEAK_REACH = 12; // samples on each side that say what happens in between

// Weights for the points a quarter, a half and three quarters of the way to the next sample.
const BETWEEN = [0.25, 0.5, 0.75].map((x) =>
  Float64Array.from({ length: 2 * PEAK_REACH }, (_, i) => {
    const d = i - PEAK_REACH + 1 - x;
    const window = Math.cos((Math.PI * d) / (2 * PEAK_REACH + 1)) ** 2;
    return (Math.sin(Math.PI * d) / (Math.PI * d)) * window;
  }),
);

const newPeak = () => ({ most: 0, tail: new Float32Array(4 * PEAK_REACH) });

// Follows the highest point of the wave in st.most, between the samples too.
function hearPeak(st, s) {
  const all = new Float32Array(st.tail.length + s.length);
  all.set(st.tail);
  all.set(s, st.tail.length);
  // Only near a high sample can it go higher still.
  const near = st.most * 0.6;
  for (let i = 2 * (PEAK_REACH - 1); i < all.length - 2 * PEAK_REACH; i++) {
    const here = Math.abs(all[i]);
    if (here > st.most) st.most = here;
    if (here < near && Math.abs(all[i + 2]) < near) continue;
    for (const weights of BETWEEN) {
      let v = 0;
      for (let k = 0; k < weights.length; k++) v += weights[k] * all[i + 2 * (k - PEAK_REACH + 1)];
      if (Math.abs(v) > st.most) st.most = Math.abs(v);
    }
  }
  st.tail = all.slice(all.length - st.tail.length);
}

// ---------- What to aim for ----------

// Loudness that the places people upload to play things at, and the highest peak that
// survives their compression.
const LOUD_GOALS = {
  online: { label: 'YouTube, TikTok, Spotify', lufs: -14, peak: -1 },
  podcast: { label: 'Podcasts, Apple Music', lufs: -16, peak: -1 },
  tv: { label: 'TV in Europe (R128)', lufs: -23, peak: -1 },
  tvUs: { label: 'TV in the US (A/85)', lufs: -24, peak: -2 },
};
const LOUD_NEAR = 1; // LU off that nobody hears

// One plain sentence on a measured mix. `m`: { whole, peak } in LUFS and dB.
function loudnessAdvice({ whole, peak }, goal) {
  if (whole === -Infinity) return 'There is nothing to hear';
  const off = whole - goal.lufs;
  const size = `${Math.abs(off).toFixed(1)} dB`;
  if (peak > goal.peak + 0.05) return `Peaks go up to ${peak.toFixed(1)} dB, which can crackle once it is uploaded`;
  if (Math.abs(off) <= LOUD_NEAR) return 'Just right for this';
  return off > 0 ? `${size} louder than this wants: it will be turned down` : `${size} quieter than this wants`;
}
