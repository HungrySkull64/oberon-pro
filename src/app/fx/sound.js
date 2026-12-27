'use strict';
// Sound effects: each one changes blocks of interleaved stereo samples in
// place. Most run in the engine (engine-steps.js), the others here. The preview and the
// export run the same code. Anything an effect must
// remember between blocks lives in the state object it is given, one per effect
// per run, so blocks must arrive in order.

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
// The nth filter memory of an effect.
const memory = (st, n) => ((st.mem ||= [])[n] ||= new Float64Array(4));

// The run() of effects that are only filters: they list them in filters(params) as
// [kind, frequency, q, dB], so the Adjust panel can draw the same curve. null: none.
function runFilters(s, frames, p, st) {
  this.filters(p).forEach((f, n) => {
    if (f && f[3] !== 0) runBiquad(s, 0, frames, biquad(...f), memory(st, n));
  });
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
  let late = 0;
  const mems = (state.effects ||= new Map());
  let steps = []; // for the engine: neighbours go there together
  const runSteps = () => {
    runEngineSteps(steps, s, frames, mems);
    steps = [];
  };
  for (const e of effects) {
    const def = EFFECT_BY_TYPE.get(e.type);
    if (def.run) {
      runSteps();
      if (!mems.has(e.id)) mems.set(e.id, {});
      runHere(e, s, frames, { t, late, keyTime, mem: mems.get(e.id) });
    } else steps.push({ id: e.id, step: engineStep(e, { frames, t, late, keyTime, kept: mems.get(e.id) }) });
    late += (def.delay || 0) / FX_RATE; // the next one gets sound from earlier
  }
  runSteps();
}

// An effect with a run() of its own.
function runHere(e, s, frames, { t, late, keyTime, mem }) {
  const def = EFFECT_BY_TYPE.get(e.type);
  if (!e.keys) {
    def.run(s, frames, e.params, mem, t - late);
    return;
  }
  // Keyframed: worked out again every few samples, too often to hear steps.
  for (let i = 0; i < frames; i += KEYED_BLOCK) {
    const n = Math.min(KEYED_BLOCK, frames - i);
    const into = i / FX_RATE - late;
    def.run(s.subarray(2 * i, 2 * (i + n)), n, paramsAt(e, keyTime(into)), mem, t + into);
  }
}

// A whole piece of sound with effects on it, in step with the piece given.
function withSoundEffects(effects, s, t) {
  const late = soundDelay(effects) * 2;
  const all = new Float32Array(s.length + late);
  all.set(s);
  applySoundEffects(effects, all, all.length / 2, t, {});
  return all.subarray(late);
}
