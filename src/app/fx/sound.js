'use strict';
// Putting effects on sound. The engine runs them (engine/core/src/sound/), a block of
// interleaved stereo samples at a time, for the preview and the export alike. What they
// remember between blocks stays in the engine, in a chain kept in the `state` they are
// given, so blocks must arrive in order. Here too: filters and delay lines for what the
// window still does itself (sound/mixes.js).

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

// Runs a filter over both channels. mem holds four numbers of history.
function runBiquad(s, from, to, f, mem) {
  for (let ch = 0; ch < 2; ch++) {
    let z1 = mem[2 * ch];
    let z2 = mem[2 * ch + 1];
    for (let i = from * 2 + ch; i < to * 2; i += 2) {
      const x = s[i];
      const y = f.b0 * x + z1;
      z1 = f.b1 * x - f.a1 * y + z2;
      z2 = f.b2 * x - f.a2 * y;
      s[i] = y;
    }
    mem[2 * ch] = z1;
    mem[2 * ch + 1] = z2;
  }
}

// A delay line per channel.
const makeLine = (n) => ({ l: new Float32Array(n), r: new Float32Array(n), i: 0, n });

// Writes at the line's head, reads any distance back (in samples, between them
// too), then moves on by one.
function writeLine(d, l, r) {
  d.l[d.i] = l;
  d.r[d.i] = r;
}
function readLine(d, ch, back) {
  const b = ch ? d.r : d.l;
  const whole = Math.floor(back);
  const near = b[(d.i - whole + d.n) % d.n];
  return near + (b[(d.i - whole - 1 + d.n) % d.n] - near) * (back - whole);
}
function stepLine(d) {
  d.i = (d.i + 1) % d.n;
}

// How many samples late the sound comes out of these effects.
const soundDelay = (effects) => effects.reduce((sum, e) => sum + (EFFECT_BY_TYPE.get(e.type).delay || 0), 0);

// Runs a clip's sound effects, in order, over one block. `t` is where the block
// starts in the clip's media, so rolling effects carry on across a cut. `keyTime` says
// where in the media it is so many seconds on, if the clip doesn't play at its usual
// speed: keyframes go by it, and effects that belong to a place in the recording. The
// sound comes out soundDelay(effects) late; playback/heard-sound.js makes up for it.
function applySoundEffects(effects, s, frames, t, state, keyTime = (seconds) => t + seconds) {
  if (!effects.length) return;
  let late = 0;
  const steps = effects.map((e) => {
    const step = engineStep(e, { frames, t, late, keyTime });
    late += (EFFECT_BY_TYPE.get(e.type).delay || 0) / FX_RATE; // the next one gets sound from earlier
    return step;
  });
  state.chain ||= ob.openEffects();
  s.set(state.chain.run(s.slice(0, 2 * frames), steps));
}

// Gives the way back to what the effects remember now.
function markEffects(state) {
  const { chain } = state;
  const back = chain?.mark();
  return () => {
    state.chain = chain;
    back?.();
  };
}

// A whole piece of sound with effects on it, in step with the piece given.
function withSoundEffects(effects, s, t) {
  const late = soundDelay(effects) * 2;
  const all = new Float32Array(s.length + late);
  all.set(s);
  applySoundEffects(effects, all, all.length / 2, t, {});
  return all.subarray(late);
}
