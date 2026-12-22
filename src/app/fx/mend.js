'use strict';
// Mends short damaged stretches of sound (clicks, or tops cut off by a level set too
// high) by working out what the sound around them would have gone on to do. No page
// elements here (test/rescue.test.js). What comes out is MEND_DELAY samples late.

const MEND_BODY = 1024; // samples mended at a time
const MEND_SIDE = 384; // more of the sound on either side, to go by
const MEND_ORDER = 32; // how far back the sound is predicted from
const MEND_MOST = 200; // most samples worked out together
const MEND_DELAY = MEND_BODY + MEND_SIDE;
const MEND_SPAN = MEND_BODY + 2 * MEND_SIDE;

// find(x) lists the damaged stretches of x as [from, to); check(was, y, length), if given,
// has the last word on each mended sample; flip: hear only what was changed.
function mendRun(st, s, frames, { find, check, flip }) {
  const m = (st.mend ||= {
    x: [0, 1].map(() => new Float64Array(MEND_SPAN)),
    out: [0, 1].map(() => new Float64Array(MEND_BODY)),
    n: 0,
  });
  for (let i = 0; i < frames; i++) {
    for (let ch = 0; ch < 2; ch++) {
      m.x[ch][2 * MEND_SIDE + m.n] = s[2 * i + ch];
      s[2 * i + ch] = m.out[ch][m.n];
    }
    if (++m.n < MEND_BODY) continue;
    m.n = 0;
    for (let ch = 0; ch < 2; ch++) {
      const x = m.x[ch];
      const y = mended(x, find, check);
      for (let i = 0; i < MEND_BODY; i++) m.out[ch][i] = flip ? x[MEND_SIDE + i] - y[MEND_SIDE + i] : y[MEND_SIDE + i];
      m.x[ch].copyWithin(0, MEND_BODY);
    }
  }
}

function mended(x, find, check) {
  const bad = find(x);
  if (!bad.length) return x;
  const y = Float64Array.from(x);
  for (const [a, b] of bad)
    for (let i = a; i < b; i++) y[i] = x[a - 1] + ((x[b] - x[a - 1]) * (i - a + 1)) / (b - a + 1);
  // Twice: the second time the first guess helps to know the sound better.
  for (let round = 0; round < 2; round++) {
    const like = predictor(y);
    if (!like) return y;
    for (const group of mendGroups(bad)) solveGroup(y, group, like);
  }
  if (check) for (const [a, b] of bad) for (let i = a; i < b; i++) y[i] = check(x[i], y[i], b - a);
  return y;
}

// The damaged samples, in groups near enough to lean on each other.
function mendGroups(bad) {
  const groups = [];
  let last = null;
  for (const [a, b] of bad) {
    if (!last || a - last[last.length - 1] > MEND_ORDER || last.length + b - a > MEND_MOST) groups.push((last = []));
    for (let i = a; i < b && last.length < MEND_MOST; i++) last.push(i);
  }
  return groups;
}

// How the sound follows from itself: the weights of its last MEND_ORDER samples,
// multiplied out with themselves for solveGroup. Null for silence.
function predictor(y) {
  const n = MEND_ORDER;
  const r = new Float64Array(n + 1);
  for (let lag = 0; lag <= n; lag++) for (let i = lag; i < y.length; i++) r[lag] += y[i] * y[i - lag];
  if (r[0] < 1e-9) return null;
  r[0] *= 1 + 1e-6;
  const a = new Float64Array(n + 1);
  a[0] = 1;
  let left = r[0];
  for (let i = 1; i <= n; i++) {
    let k = 0;
    for (let j = 0; j < i; j++) k -= a[j] * r[i - j];
    k /= left;
    const was = a.slice();
    for (let j = 1; j <= i; j++) a[j] = was[j] + k * was[i - j];
    left *= 1 - k * k;
  }
  return Float64Array.from({ length: n + 1 }, (_, lag) => {
    let sum = 0;
    for (let j = 0; j + lag <= n; j++) sum += a[j] * a[j + lag];
    return sum;
  });
}

// Picks the samples at places `at` so the sound is as predictable as it can be
// (least squares, by Cholesky).
function solveGroup(y, at, like) {
  const n = at.length;
  const L = Array.from({ length: n }, () => new Float64Array(n));
  const v = new Float64Array(n);
  const own = new Set(at);
  for (let i = 0; i < n; i++) {
    for (let lag = -MEND_ORDER; lag <= MEND_ORDER; lag++) {
      const j = at[i] + lag;
      if (!own.has(j)) v[i] -= like[Math.abs(lag)] * (y[j] || 0);
    }
    for (let j = 0; j <= i; j++) {
      let sum = like[at[i] - at[j]] || 0;
      for (let k = 0; k < j; k++) sum -= L[i][k] * L[j][k];
      L[i][j] = i === j ? Math.sqrt(Math.max(sum, 1e-12)) : sum / L[j][j];
    }
  }
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < i; k++) v[i] -= L[i][k] * v[k];
    v[i] /= L[i][i];
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) v[i] -= L[k][i] * v[k];
    v[i] /= L[i][i];
  }
  at.forEach((place, i) => {
    y[place] = v[i];
  });
}

// ---------- Finding the damage ----------

// Clicks: sudden bends far sharper than the sound around them, `times` or more.
function findClicks(x, times, longest) {
  const bend = new Float64Array(x.length);
  for (let i = 1; i < x.length - 1; i++) bend[i] = Math.abs(x[i - 1] - 2 * x[i] + x[i + 1]);
  const found = [];
  const block = 256;
  for (let from = 0; from < x.length; from += block) {
    const around = bend.slice(Math.max(0, from - block), from + 2 * block).sort();
    const usual = around[around.length >> 1] * 1.5 + 2e-5;
    for (let i = Math.max(8, from); i < Math.min(from + block, x.length - 8); i++) {
      if (bend[i] < usual * times) continue;
      const last = found[found.length - 1];
      if (last && i - last[1] < 24) last[1] = i + 3;
      else found.push([i - 2, i + 3]);
    }
  }
  return found.filter(([a, b]) => b - a <= longest);
}

// Stretches at or above `top`, where the wave was cut off.
function findTops(x, top) {
  const found = [];
  for (let i = 8; i < x.length - 8; i++) {
    if (Math.abs(x[i]) < top) continue;
    const last = found[found.length - 1];
    if (last && last[1] === i) last[1]++;
    else found.push([i, i + 1]);
  }
  return found;
}
