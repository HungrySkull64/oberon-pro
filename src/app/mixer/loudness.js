'use strict';
// How loud something sounds to people, the way broadcasters and streaming services
// measure it: ITU-R BS.1770-4, in LUFS. The engine listens (window.oberon.openEars) and
// gives the power of each LOUD_STEP; this is what is made of those numbers. No page
// elements here (test/loudness.test.js).

const LOUD_STEP = 0.1; // seconds the engine gives a number for (loudness.rs)
const LOUD_STEPS = 4; // of those in one measurement: 400 ms
const SHORT_STEPS = 30; // and in the "short" one: 3 s
const LOUD_GATE = -70; // LUFS: below this is silence
const LOUD_BELOW = -10; // LU: this far under the rest is a pause, and doesn't count

const lufs = (power) => (power > 0 ? -0.691 + 10 * Math.log10(power) : -Infinity);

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
