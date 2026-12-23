'use strict';
// The little sound that sound effects are shown on in the Effects panel, and its
// shape after an effect. No page elements here; sound-thumbs.js draws it.

const DEMO_SECONDS = 0.6;
const HEARD_FIRST = 2; // times an effect that has to learn hears the sound before it is shown

// A few drum-like hits.
function sampleHits() {
  const frames = DEMO_SECONDS * FX_RATE;
  const s = new Float32Array(frames * 2);
  for (const [at, loud, hz] of [
    [0, 0.75, 90],
    [0.2, 0.35, 700],
    [0.32, 0.6, 180],
  ]) {
    for (let i = Math.floor(at * FX_RATE); i < frames; i++) {
      const x = i / FX_RATE - at;
      const v = loud * Math.exp(-x * 16) * Math.sin(2 * Math.PI * hz * x);
      s[2 * i] += v;
      s[2 * i + 1] += v;
    }
  }
  return { s, frames };
}

// What can be wrong with a recording, as a value to add to the sound at each sample.
const DEMO_FAULTS = {
  noise: (i) => 0.11 * noiseAt(i),
  hiss: (i) => (i / FX_RATE > 0.2 && i / FX_RATE < 0.31 ? 0.3 * (noiseAt(i) - noiseAt(i - 1)) : 0),
  rumble: (i) => 0.4 * Math.sin((i / FX_RATE) * 2 * Math.PI * 23 + 2 * Math.sin((i / FX_RATE) * 19)),
  hum: (i) => 0.16 * Math.sin((i / FX_RATE) * 2 * Math.PI * 60),
  clicks: (i) => (i % 3700 < 9 && i > 2000 ? (i % 2 ? 0.8 : -0.8) : 0),
};

// Effects that the plain hits would show little of, and what they get instead:
//   faults   what is wrong with the recording
//   under    an effect that has been put on it before: [type, values]
//   clipped  loud parts are flattened
//   wide     the hits are to the left and right
//   tone     a steady tone, to see what happens to its pitch
//   learns   hears the sound a few times first, to get to know the noise
//   flows    goes on through time as the tile moves
const DEMO_SOURCES = {
  rescue: { faults: ['noise'], learns: true },
  denoise: { faults: ['noise'], learns: true },
  gate: { faults: ['noise'] },
  wind: { faults: ['rumble'] },
  hum: { faults: ['hum'] },
  clicks: { faults: ['clicks'] },
  deess: { faults: ['hiss'] },
  dry: { under: ['room', { size: 45, mix: 75 }] },
  unclip: { clipped: true },
  width: { wide: true },
  middle: { wide: true },
  wobble: { tone: true, flows: true },
  orbit: { flows: true },
  tide: { flows: true },
};
const DEMO_TONE = 2400; // Hz
const demoSource = (type) => DEMO_SOURCES[type] || {};

// The sound effect `type` is shown on: the hits, the second one brighter than when
// they are played, so that effects on treble have something to work on.
function demoSound(type) {
  const { faults = [], under, clipped, wide, tone } = demoSource(type);
  const { s, frames } = sampleHits();
  for (let i = 0; i < frames; i++) {
    const after = i / FX_RATE - 0.2;
    let v = after > 0 ? 0.3 * Math.exp(-after * 30) * noiseAt(i, 1) : 0;
    for (const fault of faults) v += DEMO_FAULTS[fault](i);
    const right = wide ? 0.5 + 0.35 * (after > 0 && after < 0.12 ? 1 : -1) : 0.5;
    for (const side of [0, 1]) {
      const at = 2 * i + side;
      s[at] = (s[at] + v) * 2 * (side ? right : 1 - right);
      if (tone) s[at] = 0.3 * Math.sin((2 * Math.PI * DEMO_TONE * i) / FX_RATE);
      if (clipped) s[at] = Math.max(-0.35, Math.min(0.35, s[at]));
    }
  }
  return under ? withSoundEffects([makeEffect(...under)], s, 0) : s;
}

// How loud a sound is in each of `columns` parts of it, left and right (0 to 1), and
// how bright: 0 all bass, 1 all treble. `pitch` is how far a tone is from DEMO_TONE, in
// octaves.
function demoShape(s, columns) {
  const per = Math.floor(s.length / 2 / columns);
  return Array.from({ length: columns }, (_, x) => {
    let [left, right, all, steps] = [0, 0, 0, 0];
    for (let i = x * per; i < (x + 1) * per; i++) {
      const [l, r] = [s[2 * i], s[2 * i + 1]];
      left = Math.max(left, Math.abs(l));
      right = Math.max(right, Math.abs(r));
      if (i === x * per) continue;
      const step = l + r - s[2 * i - 2] - s[2 * i - 1];
      steps += step * step;
      all += (l + r) ** 2;
    }
    const hz = (Math.sqrt(steps / (all + 1e-9)) * FX_RATE) / (2 * Math.PI);
    const bright = Math.log2(Math.max(100, hz) / 100) / 5; // 100 Hz to 3200 Hz
    return {
      left: Math.min(1, left),
      right: Math.min(1, right),
      bright: Math.min(1, bright),
      pitch: Math.log2(Math.max(100, hz) / DEMO_TONE),
    };
  });
}

// The demo sound's shape after effect `type` with these control values, `t` seconds
// into the tile's move.
function shapeAfter(type, values, columns, t) {
  const { learns, flows } = demoSource(type);
  const once = demoSound(type);
  const times = learns ? HEARD_FIRST + 1 : 1;
  const s = new Float32Array(once.length * times);
  for (let i = 0; i < times; i++) s.set(once, i * once.length);
  const heard = withSoundEffects([makeEffect(type, values)], s, flows ? t : 0);
  return demoShape(heard.subarray(once.length * (times - 1)), columns);
}
