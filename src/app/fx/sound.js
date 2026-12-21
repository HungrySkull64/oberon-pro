'use strict';
// Sound effects: each one changes blocks of interleaved stereo samples in
// place. The preview and the export run the same code. Anything an effect must
// remember between blocks lives in the state object it is given, one per effect
// per run, so blocks must arrive in order.

const FX_RATE = 48000;
const dbGain = (db) => Math.pow(10, db / 20);

// One standard two-pole filter (RBJ audio cookbook), remembering both channels.
function biquad(kind, freq, q, db = 0) {
  const w = (2 * Math.PI * Math.min(freq, FX_RATE * 0.49)) / FX_RATE;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const A = Math.pow(10, db / 40);
  let b0, b1, b2, a0, a1, a2;
  if (kind === 'lowpass') { b1 = 1 - cos; b0 = b2 = b1 / 2; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha; }
  else if (kind === 'highpass') { b1 = -(1 + cos); b0 = b2 = -b1 / 2; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha; }
  else if (kind === 'peak') { b0 = 1 + alpha * A; b1 = a1 = -2 * cos; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a2 = 1 - alpha / A; }
  else {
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

// A delay line per channel.
const makeLine = (n) => ({ l: new Float32Array(n), r: new Float32Array(n), i: 0, n });

// Freeverb's comb and all-pass lengths, stretched from 44.1 to 48 kHz.
const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map((n) => Math.round((n * 48) / 44.1));
const ALLPASS = [556, 441, 341, 225].map((n) => Math.round((n * 48) / 44.1));
const SPREAD = 25;

// type -> (samples, frames, params, state, time in seconds)
const SOUND_FX = {
  volume(s, frames, p) {
    const g = dbGain(p.level);
    for (let i = 0; i < frames * 2; i++) s[i] *= g;
  },

  pan(s, frames, p) {
    // The near side stays put, the far side drops away.
    const x = p.pos / 100;
    const l = x > 0 ? Math.cos((x * Math.PI) / 2) : 1;
    const r = x < 0 ? Math.cos((x * Math.PI) / 2) : 1;
    for (let i = 0; i < frames; i++) { s[2 * i] *= l; s[2 * i + 1] *= r; }
  },

  leveler(s, frames, p, st) {
    const up = Math.exp(-1 / ((p.attack / 1000) * FX_RATE));
    const down = Math.exp(-1 / ((p.release / 1000) * FX_RATE));
    const slope = 1 - 1 / p.ratio;
    const makeup = dbGain(p.gain);
    let env = st.env || 0; // how many dB it is holding back right now
    for (let i = 0; i < frames; i++) {
      const peak = Math.max(Math.abs(s[2 * i]), Math.abs(s[2 * i + 1]));
      const over = peak > 1e-6 ? Math.max(0, 20 * Math.log10(peak) - p.threshold) * slope : 0;
      const k = over > env ? up : down;
      env = over + (env - over) * k;
      const g = dbGain(-env) * makeup;
      s[2 * i] *= g;
      s[2 * i + 1] *= g;
    }
    st.env = env;
  },

  gate(s, frames, p, st) {
    const open = dbGain(p.threshold);
    const rise = Math.exp(-1 / (0.003 * FX_RATE));
    const fall = Math.exp(-1 / ((p.release / 1000) * FX_RATE));
    const hold = 0.08 * FX_RATE;
    let g = st.g ?? 1;
    let left = st.left ?? hold;
    for (let i = 0; i < frames; i++) {
      const peak = Math.max(Math.abs(s[2 * i]), Math.abs(s[2 * i + 1]));
      if (peak >= open) left = hold; else left--;
      const want = left > 0 ? 1 : 0;
      g = want + (g - want) * (want > g ? rise : fall);
      s[2 * i] *= g;
      s[2 * i + 1] *= g;
    }
    st.g = g;
    st.left = Math.max(0, left);
  },

  eq(s, frames, p, st) {
    if (p.low) runBiquad(s, 0, frames, biquad('lowshelf', 140, 0.707, p.low), memory(st, 0));
    if (p.mid) runBiquad(s, 0, frames, biquad('peak', 1200, 0.6, p.mid), memory(st, 1));
    if (p.high) runBiquad(s, 0, frames, biquad('highshelf', 6500, 0.707, p.high), memory(st, 2));
  },

  cut(s, frames, p, st) {
    if (p.low > 20) for (let n = 0; n < 2; n++) runBiquad(s, 0, frames, biquad('highpass', p.low, [0.541, 1.307][n]), memory(st, n));
    if (p.high < 20000) for (let n = 0; n < 2; n++) runBiquad(s, 0, frames, biquad('lowpass', p.high, [0.541, 1.307][n]), memory(st, 2 + n));
  },

  drive(s, frames, p) {
    const k = 1 + Math.pow(p.amount / 100, 2) * 40;
    const level = 1 / Math.tanh(k * 0.5) / 2; // keeps a half-scale signal about as loud
    const mix = p.mix / 100;
    for (let i = 0; i < frames * 2; i++) s[i] += (Math.tanh(s[i] * k) * level - s[i]) * mix;
  },

  phone(s, frames, p, st) {
    const mix = p.mix / 100;
    const dry = s.slice(0, frames * 2);
    for (let i = 0; i < frames; i++) s[2 * i] = s[2 * i + 1] = (s[2 * i] + s[2 * i + 1]) / 2;
    for (let n = 0; n < 2; n++) runBiquad(s, 0, frames, biquad('highpass', 420, 0.8), memory(st, n));
    for (let i = 0; i < frames * 2; i++) s[i] = Math.tanh(s[i] * 5) * 0.45;
    for (let n = 0; n < 2; n++) runBiquad(s, 0, frames, biquad('lowpass', 3000, 0.9), memory(st, 2 + n));
    for (let i = 0; i < frames * 2; i++) s[i] = dry[i] + (s[i] - dry[i]) * mix;
  },

  echo(s, frames, p, st) {
    const d = (st.line ||= makeLine(FX_RATE * 2));
    const delay = Math.max(1, Math.round((p.time / 1000) * FX_RATE));
    const fb = p.repeat / 100;
    const mix = p.mix / 100;
    for (let i = 0; i < frames; i++) {
      const at = (d.i - delay + d.n) % d.n;
      const l = d.l[at];
      const r = d.r[at];
      d.l[d.i] = s[2 * i] + l * fb;
      d.r[d.i] = s[2 * i + 1] + r * fb;
      d.i = (d.i + 1) % d.n;
      s[2 * i] += l * mix;
      s[2 * i + 1] += r * mix;
    }
  },

  // Reverb in the style of Freeverb (public domain): eight combs, four all-passes a side.
  room(s, frames, p, st) {
    if (!st.sides) {
      st.sides = [0, SPREAD].map((extra) => ({
        combs: COMBS.map((n) => ({ b: new Float32Array(n + extra), i: 0, low: 0 })),
        passes: ALLPASS.map((n) => ({ b: new Float32Array(n + extra), i: 0 })),
      }));
    }
    const fb = 0.7 + 0.28 * (p.size / 100);
    const damp = 0.4 * (p.damp / 50);
    const mix = p.mix / 100;
    for (let i = 0; i < frames; i++) {
      const input = (s[2 * i] + s[2 * i + 1]) * 0.03;
      for (let ch = 0; ch < 2; ch++) {
        let out = 0;
        for (const c of st.sides[ch].combs) {
          const y = c.b[c.i];
          c.low = y * (1 - damp) + c.low * damp;
          c.b[c.i] = input + c.low * fb;
          if (++c.i === c.b.length) c.i = 0;
          out += y;
        }
        for (const a of st.sides[ch].passes) {
          const y = a.b[a.i];
          a.b[a.i] = out + y * 0.5;
          out = y - out;
          if (++a.i === a.b.length) a.i = 0;
        }
        s[2 * i + ch] = s[2 * i + ch] * (1 - mix * 0.5) + out * mix;
      }
    }
  },

  submerge(s, frames, p, st, t) {
    // A lowpass that breathes, plus a slow wobble in pitch.
    const d = (st.line ||= makeLine(4096));
    const depth = p.depth / 100;
    const sway = p.sway / 100;
    for (let i = 0; i < frames; i++) {
      const now = t + i / FX_RATE;
      d.l[d.i] = s[2 * i];
      d.r[d.i] = s[2 * i + 1];
      for (let ch = 0; ch < 2; ch++) {
        const back = 1200 + 700 * sway * Math.sin(2 * Math.PI * 0.35 * now + ch * 0.9);
        const whole = Math.floor(back);
        const frac = back - whole;
        const b = ch ? d.r : d.l;
        const a0 = b[(d.i - whole + d.n) % d.n];
        const a1 = b[(d.i - whole - 1 + d.n) % d.n];
        s[2 * i + ch] = a0 + (a1 - a0) * frac;
      }
      d.i = (d.i + 1) % d.n;
    }
    for (let i = 0; i < frames; i += 64) {
      const f = 9000 * Math.pow(0.028, depth) * (1 + 0.35 * sway * Math.sin(2 * Math.PI * 0.21 * (t + i / FX_RATE)));
      for (let n = 0; n < 2; n++) runBiquad(s, i, Math.min(frames, i + 64), biquad('lowpass', f, 0.8), memory(st, n));
    }
  },

  tide(s, frames, p, st, t) {
    const amount = p.amount / 100;
    for (let i = 0; i < frames; i++) {
      const a = 2 * Math.PI * p.speed * (t + i / FX_RATE);
      const swell = 1 - amount * 0.75 * (0.5 - 0.5 * Math.cos(a * 2));
      const side = amount * 0.8 * Math.sin(a);
      s[2 * i] *= swell * (1 - Math.max(0, side));
      s[2 * i + 1] *= swell * (1 + Math.min(0, side));
    }
  },
};

// Runs a clip's sound effects, in order, over one block. `t` is where the block
// starts in the clip's media, so rolling effects carry on across a cut.
function applySoundEffects(effects, s, frames, t, state) {
  const mems = (state.effects ||= new Map());
  for (const e of effects) {
    if (!mems.has(e.id)) mems.set(e.id, {});
    SOUND_FX[e.type](s, frames, e.params, mems.get(e.id), t);
  }
}
