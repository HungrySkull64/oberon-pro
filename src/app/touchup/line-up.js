'use strict';
// Finding how far recordings of the same moment are out of step, from how their sound
// rises and falls. No page elements here (test/touchup-stack.test.js).

const LINE_UP_REACH = 600; // seconds they can be apart
const LINE_UP_PART = 600; // seconds of the one are looked for in all of the other
const LINE_UP_SURE = 0.45; // how alike they must be, and
const LINE_UP_CLEAR = 0.15; // how much more than anywhere else
const LINE_UP_FLOOR = -50; // dB below the voice, where a room is
const IN_STEP = 0.012; // seconds nobody hears or sees

// How many seconds later than now layer b should start to be in step with layer a, or
// null if their sounds don't say. The peaks are those of stack.js, for `seconds` in all.
function stepBetween(a, b, perSecond) {
  const coarse = 20;
  const rough = bestLag(levelsFor(a, perSecond, coarse), middleOf(levelsFor(b, perSecond, coarse), coarse), {
    from: (a.from - b.to) * coarse,
    to: (a.to - b.from) * coarse,
    most: LINE_UP_REACH * coarse,
    least: Math.min(20, 0.5 * Math.min(a.to - a.from, b.to - b.from)) * coarse,
  });
  if (!rough || rough.like < LINE_UP_SURE || rough.like - rough.next < LINE_UP_CLEAR) return null;
  const about = Math.round((rough.lag / coarse) * perSecond);
  const near = 0.15 * perSecond;
  const [x, y] = [levelsFor(a, perSecond, perSecond), levelsFor(b, perSecond, perSecond)];
  const fine = bestLag(x, y, { from: about - near, to: about + near, most: Infinity, least: perSecond });
  return fine ? fine.lag / perSecond : null;
}

// How a layer's loudness (in dB) jumps about the usual of that moment, `rate` times a
// second: { at, v }, `at` being where v starts, in those steps. A voice does so alike in
// every microphone, however softly the farther ones hear it.
function levelsFor(l, perSecond, rate) {
  const step = perSecond / rate;
  const at = Math.round(l.from * rate);
  const { loud } = voiceOf(l, perSecond);
  const db = Float32Array.from({ length: Math.max(0, Math.floor(l.to * rate) - at) }, (_, i) => {
    let sum = 0;
    for (let k = 0; k < step; k++) sum += l.peaks[Math.round((at + i) * step) + k] || 0;
    return Math.max(LINE_UP_FLOOR, 20 * Math.log10(sum / step / loud + 1e-6));
  });
  const usual = aroundEach(db, Math.round(rate / 2));
  return { at, v: db.map((x, i) => x - usual[i]) };
}

// The middle of a long one, so that hours of sound don't take minutes to compare.
function middleOf({ at, v }, rate) {
  const from = Math.max(0, Math.floor((v.length - LINE_UP_PART * rate) / 2));
  return { at: at + from, v: v.subarray(from, v.length - from) };
}

// The mean of each and its `near` neighbours on both sides.
function aroundEach(v, near) {
  const sums = new Float64Array(v.length + 1);
  for (let i = 0; i < v.length; i++) sums[i + 1] = sums[i] + v[i];
  return v.map((_, i) => {
    const [a, b] = [Math.max(0, i - near), Math.min(v.length, i + near + 1)];
    return (sums[b] - sums[a]) / (b - a);
  });
}

// The number of steps y has to move to be most like x: { lag, like, next }, next being how
// alike they are at the best place that isn't near it.
function bestLag(x, y, { from, to, most, least }) {
  const tried = [];
  for (let lag = Math.ceil(Math.max(from, -most)); lag <= Math.min(to, most); lag++) {
    const like = likeAt(x, y, lag, least);
    if (like !== null) tried.push({ lag, like });
  }
  if (!tried.length) return null;
  const best = tried.reduce((a, b) => (b.like > a.like ? b : a));
  const next = tried.reduce((n, t) => (Math.abs(t.lag - best.lag) > 15 ? Math.max(n, t.like) : n), 0);
  return { ...best, next };
}

function likeAt(x, y, lag, least) {
  const a = Math.max(x.at, y.at + lag);
  const b = Math.min(x.at + x.v.length, y.at + lag + y.v.length);
  if (b - a < least) return null;
  let [xx, yy, xy] = [0, 0, 0];
  for (let i = a; i < b; i++) {
    const [p, q] = [x.v[i - x.at], y.v[i - y.at - lag]];
    xx += p * p;
    yy += q * q;
    xy += p * q;
  }
  return xx && yy ? xy / Math.sqrt(xx * yy) : 0;
}

// How much each layer has to move, in order: { by, sure, beside }. Each goes by the layer it is
// surest to share sound with among those in step already; the longest stays. Layers that
// share none, as when everyone was recorded at home, stay where they were put. `beside` is
// the place in the list of the layer it went by.
function stepsFor(layers, perSecond) {
  const out = layers.map(() => null);
  const order = layers.map((l, i) => i).sort((i, j) => layers[j].to - layers[j].from - (layers[i].to - layers[i].from));
  if (order.length) out[order[0]] = { by: 0, sure: true };
  for (let more = true; more;) {
    more = false;
    for (const i of order.filter((n) => !out[n])) {
      for (const j of order.filter((n) => out[n]?.sure)) {
        if (layers[i].track === layers[j].track) continue;
        const step = stepBetween(layers[j], layers[i], perSecond);
        if (step === null) continue;
        out[i] = { by: out[j].by + step, sure: true, beside: j };
        more = true;
        break;
      }
    }
  }
  return out.map((s) => s || { by: 0, sure: false });
}

// The same with the sound itself, for two pieces in both ears that should start together:
// how many seconds later y should be, or null. It is off by `reach` at most.
function stepInSound(x, y, rate, reach) {
  const every = 4;
  const mono = (s) =>
    Float32Array.from({ length: Math.floor(s.length / 2 / every) }, (_, i) => {
      let sum = 0;
      for (let k = 0; k < every * 2; k++) sum += s[i * every * 2 + k];
      return sum / every / 2;
    });
  const steps = Math.round((reach * rate) / every);
  const [a, b] = [mono(x), mono(y)].map((v) => ({ at: 0, v }));
  const found = bestLag(a, b, { from: -steps, to: steps, most: Infinity, least: rate / every });
  return found && Math.abs(found.like) > 0.2 ? (found.lag * every) / rate : null;
}
