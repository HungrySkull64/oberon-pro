'use strict';
// Ducking: a track makes way while another one has something to say, such as music
// under a voice. No page elements here (test/mixer.test.js).

const DUCK_STEP = 240; // sample frames (5 ms) the loudness is looked at together
const DUCK_LOUD = 0.01; // -40 dB: quieter than this is taken for a pause
const DUCK_HOLD = 0.35; // seconds of quiet before it comes back up: words have gaps
const DUCK_DOWN = 60; // ms to go down

// Turns `s` down where `key`, the other track's sound at the same time, is loud. `st`
// lasts as long as the mix: { db, quiet }.
function duckUnder(s, key, { by, back }, st) {
  const move = (ms) => 1 - Math.exp((-1000 * DUCK_STEP) / (ms * AUDIO_RATE));
  for (let i = 0; i < s.length; i += 2 * DUCK_STEP) {
    const end = Math.min(s.length, i + 2 * DUCK_STEP);
    let peak = 0;
    for (let j = i; j < end; j++) peak = Math.max(peak, Math.abs(key[j]));
    st.quiet = peak > DUCK_LOUD ? 0 : (st.quiet ?? DUCK_HOLD) + DUCK_STEP / AUDIO_RATE;
    const want = st.quiet < DUCK_HOLD ? by : 0;
    const was = st.db || 0;
    st.db = was + (want - was) * move(want > was ? DUCK_DOWN : back);
    const [a, b] = [dbGain(-was), dbGain(-st.db)];
    for (let j = i; j < end; j += 2) {
      const g = a + ((b - a) * (j - i)) / (2 * DUCK_STEP);
      s[j] *= g;
      s[j + 1] *= g;
    }
  }
}
