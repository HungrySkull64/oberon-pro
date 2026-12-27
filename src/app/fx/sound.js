'use strict';
// Putting effects on sound. The engine runs them (engine/core/src/sound/): on the edit in its
// mixer (mixer/plan.js), and here on a piece of sound by itself, to be listened to or drawn. What
// they remember between blocks stays in the engine, in a chain kept in the `state` they are
// given, so blocks must arrive in order. Here too: the filter that the curves are drawn by.

const FX_RATE = 48000;
const KEYED_BLOCK = 64; // samples a keyframed control holds still for
// Samples in a piece of sound that is taken apart into its pitches, and in one that is mended
// with what is around it. Effects made with these hold sound back by as much. The engine has
// the same numbers (spectrum.rs and mend.rs in engine/core/src/sound/).
const SPECTRUM = 2048;
const MEND_DELAY = 1408;
const dbGain = (db) => Math.pow(10, db / 20);

// One standard two-pole filter (RBJ audio cookbook), remembering both channels.
function biquad(kind, freq, q, db = 0) {
  const w = (2 * Math.PI * Math.min(freq, FX_RATE * 0.49)) / FX_RATE;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const A = Math.pow(10, db / 40);
  let b0, b1, b2, a0, a1, a2;
  if (kind === 'lowpass') {
    b1 = 1 - cos;
    b0 = b2 = b1 / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (kind === 'highpass') {
    b1 = -(1 + cos);
    b0 = b2 = -b1 / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (kind === 'bandpass') {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (kind === 'peak') {
    b0 = 1 + alpha * A;
    b1 = a1 = -2 * cos;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a2 = 1 - alpha / A;
  } else {
    const s = kind === 'lowshelf' ? 1 : -1;
    const r = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 - s * (A - 1) * cos + r);
    b1 = s * 2 * A * (A - 1 - s * (A + 1) * cos);
    b2 = A * (A + 1 - s * (A - 1) * cos - r);
    a0 = A + 1 + s * (A - 1) * cos + r;
    a1 = -s * 2 * (A - 1 + s * (A + 1) * cos);
    a2 = A + 1 + s * (A - 1) * cos - r;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

// How many samples late the sound comes out of these effects.
const soundDelay = (effects) => effects.reduce((sum, e) => sum + (EFFECT_BY_TYPE.get(e.type).delay || 0), 0);

// What the engine needs to put effects, in order, on `frames` of sound that start at `t` in the
// clip's media, so rolling effects carry on across a cut. `keyTime` says where in the media it
// is so many seconds on, if the clip doesn't play at its usual speed: keyframes go by it, and
// effects that belong to a place in the recording.
function engineSteps(effects, frames, t, keyTime = (seconds) => t + seconds) {
  let late = 0;
  return effects.map((e) => {
    const step = engineStep(e, { frames, t, late, keyTime });
    late += (EFFECT_BY_TYPE.get(e.type).delay || 0) / FX_RATE; // the next one gets sound from earlier
    return step;
  });
}

// Runs sound effects over one block, `frames` of it. The sound comes out soundDelay(effects)
// late.
function applySoundEffects(effects, s, frames, t, state) {
  if (!effects.length) return;
  state.chain ||= ob.openEffects();
  s.set(state.chain.run(s.slice(0, 2 * frames), engineSteps(effects, frames, t)));
}

// A whole piece of sound with effects on it, in step with the piece given.
function withSoundEffects(effects, s, t) {
  const late = soundDelay(effects) * 2;
  const all = new Float32Array(s.length + late);
  all.set(s);
  applySoundEffects(effects, all, all.length / 2, t, {});
  return all.subarray(late);
}
