'use strict';
// Sound effects that make a voice better: one that rescues a whole bad recording,
// one that polishes a good one, and one that keeps it equally loud. The steps they
// share are at the end. How these are written: catalog.js and sound.js.

const LIMITER_DELAY = 96; // samples `limiter` holds sound back

const SOUND_RESCUE_EFFECTS = [
  {
    type: 'rescue',
    kind: 'audio',
    name: 'Rescue Recording',
    about: 'Fixes a bad recording all at once: noise, wind, echo, hum, and a clear, even voice',
    words: 'enhance outdoor outside clean noise bad fix improve podcast lecture repair',
    demo: { noise: 45, level: -14 },
    delay: SPECTRUM + LIMITER_DELAY,
    single: true,
    params: [
      num('noise', 'Less noise', 18, [0, 50], 'dB', { step: 0.5 }),
      num('wind', 'Less wind', 25, [0, 100], '%'),
      num('echo', 'Less room', 20, [0, 100], '%'),
      num('clear', 'Clearer voice', 40, [0, 100], '%'),
      num('even', 'Even loudness', 70, [0, 100], '%'),
      num('level', 'How loud', -18, [-36, -8], 'dB', { step: 0.5 }),
      pick('hum', 'Electric hum', '0', [
        ['0', 'None'],
        ['50', '50 Hz (Europe, Asia)'],
        ['60', '60 Hz (Americas)'],
      ]),
      pick('hear', 'Hear', 'clean', [
        ['clean', 'The result'],
        ['taken', 'Only what is taken out'],
      ]),
      num('extra', 'Counts as noise', 2, [-10, 20], 'dB', { fold: 'Fine tuning', step: 0.5 }),
      num('smooth', 'Smoothness', 60, [0, 100], '%', { fold: 'Fine tuning' }),
      num('low', 'More noise in lows', 0, [-15, 15], 'dB', { fold: 'Fine tuning', step: 0.5 }),
      num('mid', 'More noise in middle', 0, [-15, 15], 'dB', { fold: 'Fine tuning', step: 0.5 }),
      num('high', 'More noise in highs', 0, [-15, 15], 'dB', { fold: 'Fine tuning', step: 0.5 }),
      num('reach', 'Wind comes up to', 500, [120, 2000], 'Hz', { fold: 'Fine tuning', step: 1 }),
      num('tail', 'Room rings for', 0.6, [0.15, 3], 's', { fold: 'Fine tuning', step: 0.01 }),
      num('cut', 'Nothing below', 75, [20, 300], 'Hz', { fold: 'Fine tuning', step: 1 }),
      num('softs', 'Soft S', 35, [0, 100], '%', { fold: 'Fine tuning' }),
    ],
    tune: ({ noise, quiet, voice, hum, wind }) => {
      const { profile, take } = noiseToTake(noise, voice - quiet);
      return { noise: take, wind: wind < 20 ? 15 : wind, hum: String(hum), profile, voice: Math.round(voice) };
    },
    run(s, frames, p, st) {
      const flip = p.hear === 'taken';
      if (+p.hum && !flip) runHum(stepOf(st, 'hum'), s, frames, { base: +p.hum, times: 10, depth: 30, width: 3 });
      cleanSpectrum(st, s, frames, { ...p, flip });
      if (flip) {
        // As late as it would be otherwise.
        holdBack(stepOf(st, 'wait'), s, frames, LIMITER_DELAY);
        return;
      }
      for (const n of [0, 1]) runBiquad(s, 0, frames, biquad('highpass', p.cut, 0.7), memory(st, n));
      clearVoice(stepOf(st, 'clear'), s, frames, { mud: p.clear * 0.6, clear: p.clear, air: p.clear * 0.7 });
      runStep(st, 'deess', s, frames, { amount: p.softs, from: -36, freq: 5500 });
      evenOut(stepOf(st, 'even'), s, frames, { level: p.level, strength: p.even, most: 24, speed: 1, voice: p.voice });
      runStep(st, 'limiter', s, frames, { boost: 0, top: -1, release: 120 });
    },
  },

  {
    type: 'polish',
    kind: 'audio',
    name: 'Voice Polish',
    about: 'Makes a clean voice sound produced: warm, clear and close',
    words: 'enhance podcast radio clarity presence improve',
    demo: { punch: 100 },
    delay: LIMITER_DELAY,
    params: [
      num('warm', 'Warmth', 25, [-100, 100], '%'),
      num('mud', 'Less mud', 35, [0, 100], '%'),
      num('clear', 'Clearness', 45, [0, 100], '%'),
      num('air', 'Air', 35, [0, 100], '%'),
      num('punch', 'Close and steady', 45, [0, 100], '%'),
      num('softs', 'Soft S', 40, [0, 100], '%'),
      num('level', 'Volume', 0, [-24, 24], 'dB', { step: 0.5 }),
    ],
    run(s, frames, p, st) {
      runBiquad(s, 0, frames, biquad('highpass', 60, 0.7), memory(st, 0));
      runBiquad(s, 0, frames, biquad('lowshelf', 180, 0.7, p.warm * 0.07), memory(st, 1));
      clearVoice(stepOf(st, 'clear'), s, frames, p);
      const x = p.punch / 100;
      const press = { threshold: -20 - 14 * x, ratio: 1 + 4 * x, attack: 6, release: 130, gain: 9 * x };
      runStep(st, 'leveler', s, frames, press);
      runStep(st, 'deess', s, frames, { amount: p.softs, from: -32, freq: 5500 });
      runStep(st, 'limiter', s, frames, { boost: p.level, top: -1, release: 100 });
    },
  },

  {
    type: 'even',
    kind: 'audio',
    name: 'Even Loudness',
    about: 'Rides the volume for you: brings up quiet talkers and holds back loud ones',
    words: 'level automatic gain agc normalize quiet loud steady',
    demo: { level: -10, speed: 5 },
    delay: LIMITER_DELAY,
    params: [
      num('level', 'How loud', -18, [-36, -8], 'dB', { step: 0.5 }),
      num('strength', 'Strength', 80, [0, 100], '%'),
      num('most', 'Changes at most', 18, [0, 40], 'dB', { step: 0.5 }),
      num('speed', 'Speed', 1, [0.2, 5], 'times', { step: 0.05 }),
    ],
    tune: ({ voice }) => ({ voice: Math.round(voice) }),
    run(s, frames, p, st) {
      evenOut(st, s, frames, p);
      runStep(st, 'limiter', s, frames, { boost: 0, top: -1, release: 120 });
    },
  },
];

// ---------- Steps ----------

// Another effect, run as one step of this one.
const runStep = (st, type, s, frames, params) => EFFECT_BY_TYPE.get(type).run(s, frames, params, stepOf(st, type));

function clearVoice(st, s, frames, { mud, clear, air }) {
  runBiquad(s, 0, frames, biquad('peak', 300, 0.9, -mud * 0.07), memory(st, 0));
  runBiquad(s, 0, frames, biquad('peak', 3200, 0.7, clear * 0.07), memory(st, 1));
  runBiquad(s, 0, frames, biquad('highshelf', 9000, 0.7, air * 0.07), memory(st, 2));
}

function holdBack(st, s, frames, samples) {
  const line = (st.line ||= makeLine(samples + 1));
  for (let i = 0; i < frames; i++) {
    writeLine(line, s[2 * i], s[2 * i + 1]);
    for (let ch = 0; ch < 2; ch++) s[2 * i + ch] = readLine(line, ch, samples);
    stepLine(line);
  }
}

// Follows how loud the voice is, leaving pauses out, and moves it towards `level`.
// `voice` is how loud it is on the whole, if known, so it starts out right.
const EVEN_STEP = 64; // samples between two looks at the loudness
function evenOut(st, s, frames, { level, strength, most, speed, voice }) {
  const m = (st.ride ||= { n: 0, sum: 0, near: 0, usual: voice ?? null, g: null });
  const wanted = () => {
    if (m.usual === null) return 1;
    return dbGain(Math.max(-most, Math.min(most, ((level - m.usual) * strength) / 100)));
  };
  m.g ??= wanted();
  m.to ??= m.g;
  const glide = glideOver(60);
  for (let i = 0; i < frames; i++) {
    m.sum += (s[2 * i] * s[2 * i] + s[2 * i + 1] * s[2 * i + 1]) / 2;
    if (++m.n === EVEN_STEP) {
      followLoudness(m, speed);
      m.to = wanted();
    }
    m.g += (m.to - m.g) * glide;
    s[2 * i] *= m.g;
    s[2 * i + 1] *= m.g;
  }
}

function followLoudness(m, speed) {
  const step = EVEN_STEP / FX_RATE;
  m.near += (m.sum / EVEN_STEP - m.near) * (step / 0.12);
  m.sum = m.n = 0;
  const now = 10 * Math.log10(m.near + 1e-12);
  if (now < -70) return;
  m.usual ??= now;
  // Far below the voice is a pause, not a quiet voice; it only counts a little, so a
  // much quieter speaker is still found after a while.
  const over = now - m.usual;
  const share = over > 0 ? 1.6 : over > -12 ? 1 : 0.08;
  m.usual += over * Math.min(1, (step * speed * share) / 1.2);
}
