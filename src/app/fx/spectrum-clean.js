'use strict';
// Decides, pitch by pitch and moment by moment, how much of a sound is noise, wind
// or the room's echo, and turns that part down. No page elements here
// (test/rescue.test.js). What it is told, all optional:
//   noise     how many dB to take off steady noise    profile   what that noise sounds like (toBands)
//   extra     dB added to the profile                 low, mid, high   the same for one region
//   smooth    0..100, steadier but less exact
//   wind      0..100    reach   Hz it comes up to
//   echo      0..100    tail    seconds the room rings
//   flip      hear only what is taken away
const HOP_SECONDS = SPECTRUM_HOP / FX_RATE;
const ECHO_LATE = 4; // pieces after a sound when its echo starts to count

function cleanSpectrum(st, s, frames, want) {
  const m = (st.clean ||= newCleaner());
  spectrumRun(st, s, frames, (power, gain) => {
    gain.fill(1);
    if (want.noise > 0) lessNoise(m, power, gain, want);
    if (want.wind > 0) lessWind(m, power, gain, want);
    if (want.echo > 0) lessEcho(m, power, gain, want);
    if (want.flip) for (let k = 0; k <= HALF; k++) gain[k] = 1 - gain[k];
  });
}

const newCleaner = () => ({
  profile: null, // the list the powers below were made from
  noise: new Float64Array(HALF + 1),
  slow: null, // for guessing the noise, when there is no profile
  clean: new Float64Array(HALF + 1), // how much was left last time
  wind: new Float64Array(HALF + 1).fill(1),
  echo: new Float64Array(HALF + 1).fill(1),
  past: Array.from({ length: ECHO_LATE }, () => new Float64Array(HALF + 1)),
});

// ---------- Steady noise ----------

function lessNoise(m, power, gain, want) {
  if (want.profile) {
    if (m.profile !== want.profile) m.noise = fromBands(want.profile);
    m.profile = want.profile;
  } else guessNoise(m, power);
  const least = dbGain(-want.noise);
  const hold = 0.9 + 0.085 * ((want.smooth ?? 60) / 100);
  const raw = (m.raw ||= new Float64Array(HALF + 1));
  const louder = regionGains(m, want);
  for (let k = 0; k <= HALF; k++) {
    const noise = m.noise[k] * louder[k] + 1e-14;
    // Mostly what was there a moment ago, a little what is there now: this keeps
    // what's left of the noise from twittering.
    const now = Math.max(0, power[k] / noise - 1);
    const ratio = hold * (m.clean[k] / noise) + (1 - hold) * now;
    raw[k] = ratio / (1 + ratio);
    m.clean[k] = raw[k] * raw[k] * power[k];
  }
  for (let k = 0; k <= HALF; k++) {
    const g = (raw[Math.max(0, k - 1)] + 2 * raw[k] + raw[Math.min(HALF, k + 1)]) / 4;
    gain[k] *= Math.max(least, g);
  }
}

// How much louder than measured the noise is taken to be, for each pitch.
function regionGains(m, { extra = 0, low = 0, mid = 0, high = 0 }) {
  return curveFor(m, 'louder', [extra, low, mid, high], (hz) =>
    Math.pow(10, (extra + (hz < 400 ? low : hz < 3500 ? mid : high)) / 10),
  );
}

// A value for each pitch, worked out again only when `values` have changed.
function curveFor(m, name, values, at) {
  const now = values.join();
  if (m[name]?.now !== now)
    m[name] = { now, curve: Float64Array.from({ length: HALF + 1 }, (_, k) => at(pitchOfBin(k))) };
  return m[name].curve;
}

// The quietest each pitch has been lately is noise.
function guessNoise(m, power) {
  if (!m.slow) m.slow = { near: Float64Array.from(power), least: Float64Array.from(power) };
  const { near, least } = m.slow;
  const rise = Math.pow(10, 0.3 * HOP_SECONDS);
  for (let k = 0; k <= HALF; k++) {
    near[k] += (power[k] - near[k]) * 0.12;
    least[k] = Math.min(near[k], least[k] * rise + 1e-13);
    m.noise[k] = least[k] * 1.8;
  }
}

// ---------- Wind ----------

// Wind is loudest where voices have nothing, below 70 Hz, and falls away evenly
// going up. So what is down there tells how much of the rest is wind.
function lessWind(m, power, gain, want) {
  const deep = (power[1] + power[2] + power[3]) / 3;
  const base = pitchOfBin(2);
  const steep = 3 / Math.log10(Math.max(1.5, want.reach / base)); // 30 dB down where it ends
  const shape = curveFor(m, 'shape', [want.reach], (hz) => Math.pow(Math.max(hz, base) / base, -steep));
  const more = (0.5 + (want.wind / 100) * 5) * deep;
  const least = dbGain(-12 - want.wind * 0.3);
  for (let k = 0; k <= HALF; k++) {
    const wind = shape[k] * more;
    const g = Math.max(least, Math.sqrt(Math.max(0, 1 - wind / (power[k] + 1e-14))));
    m.wind[k] += (g - m.wind[k]) * (g < m.wind[k] ? 0.7 : 0.35);
    gain[k] *= m.wind[k];
  }
}

// ---------- The room's echo ----------

// An echo is what was heard a moment ago, fainter by how fast the room falls silent.
function lessEcho(m, power, gain, want) {
  const late = m.past.shift();
  const fall = Math.pow(10, (-6 * ECHO_LATE * HOP_SECONDS) / want.tail);
  const more = 0.4 + (want.echo / 100) * 2.6;
  const least = dbGain(-4 - want.echo * 0.16);
  const before = m.past[m.past.length - 1];
  const now = new Float64Array(HALF + 1);
  // Rings on for as long as the room does.
  const ring = Math.pow(10, (-6 * HOP_SECONDS) / want.tail);
  for (let k = 0; k <= HALF; k++) {
    now[k] = Math.max(power[k] * 0.5 + before[k] * 0.5 * ring, before[k] * ring);
    const echo = late[k] * fall * more;
    const g = Math.max(least, Math.sqrt(Math.max(0, 1 - echo / (power[k] + 1e-14))));
    m.echo[k] += (g - m.echo[k]) * 0.6;
    gain[k] *= m.echo[k];
  }
  m.past.push(now);
}
