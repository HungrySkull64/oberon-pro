'use strict';
// A podcast or talk recorded on several microphones or cameras, stacked on the tracks:
// which layer does what, who is talking when, and what to cut from all of them at once.
// No page elements here (test/touchup-stack.test.js). Times are seconds from the start
// of the stack.
//
// A layer is one clip with sound: { peaks, words, from, to, pictured }, with
//   peaks     how loud it is from the start of the stack on, `perSecond` times a second
//   words     what is heard in it, or null if unknown
//   from, to  where it lies
//   pictured  it has a picture too
// sortLayers adds `role`:
//   'talk'    someone's voice                    'copy'  only hears what the others do
//   'music'   plays on, and isn't cut            'sound' anything else that is heard
//   'idle'    a camera or microphone without talk

const CLOSE_BY = 0.4; // of the one talking (-8 dB): as loud as this is talking too
const SAME_EARS = 0.85; // how alike two layers rise and fall if they hear the same
const STEADY = 0.85; // of the time, music is within 20 dB of its loudest
const FEW_WORDS = 3;

const ownPeaks = (l, perSecond) => l.peaks.slice(Math.floor(l.from * perSecond), Math.ceil(l.to * perSecond));

// How loud the layer is when it is the one talking, and how far above its room (dB).
function voiceOf(l, perSecond) {
  const part = ownPeaks(l, perSecond).sort(); // by size: they are numbers in a typed array
  if (!part.length) return { loud: 1e-5, above: 0 };
  const at = (share) => Math.max(1e-5, part[Math.floor(share * (part.length - 1))]);
  return { loud: at(0.97), above: 20 * Math.log10(at(0.97) / at(0.1)) };
}

function isMusic(l, perSecond) {
  if (l.pictured || !l.words || l.words.length / (l.to - l.from) > 0.5) return false;
  const part = ownPeaks(l, perSecond);
  const { loud } = voiceOf(l, perSecond);
  return loud > 0.003 && part.reduce((n, p) => n + (p > loud / 10), 0) > STEADY * part.length;
}

function roleOf(l, perSecond) {
  if (isMusic(l, perSecond)) return 'music';
  const talks = l.words ? l.words.length >= FEW_WORDS : voiceOf(l, perSecond).above > 12;
  if (talks) return 'talk';
  return l.pictured ? 'idle' : 'sound';
}

// ---------- Layers that hear the same ----------

const TENTHS = 10; // a second

// How loud the layer is each tenth of a second, in dB below its own voice.
function risesAndFalls(l, perSecond, seconds) {
  const { loud } = voiceOf(l, perSecond);
  const step = perSecond / TENTHS;
  return Float32Array.from({ length: Math.ceil(seconds * TENTHS) }, (_, i) => {
    let most = 0;
    for (let k = Math.floor(i * step); k < (i + 1) * step; k++) most = Math.max(most, l.peaks[k] || 0);
    return Math.max(-35, Math.min(0, 20 * Math.log10(most / loud + 1e-6)));
  });
}

// How alike two rows of numbers are over [a, b): 1 is the same, 0 nothing in common.
function likeness(x, y, a, b) {
  const n = b - a;
  let [sx, sy, xx, yy, xy] = [0, 0, 0, 0, 0];
  for (let i = a; i < b; i++) {
    sx += x[i];
    sy += y[i];
    xx += x[i] * x[i];
    yy += y[i] * y[i];
    xy += x[i] * y[i];
  }
  const spread = Math.sqrt((xx - (sx * sx) / n) * (yy - (sy * sy) / n));
  return spread > 0 ? (xy - (sx * sy) / n) / spread : 0;
}

// Marks talking layers that only hear what the others together do, like a camera's own
// sound next to the microphones. Heard as well, they would echo. The clearest stay.
function markCopies(layers, perSecond, seconds) {
  const talking = layers.filter((l) => l.role === 'talk');
  const levels = new Map(talking.map((l) => [l, risesAndFalls(l, perSecond, seconds)]));
  const copies = () => {
    const on = talking.filter((l) => l.role === 'talk');
    if (on.length < 2) return [];
    return on.filter((l) => {
      const others = on.filter((x) => x !== l).map((x) => levels.get(x));
      const rest = others[0].map((_, i) => Math.max(...others.map((o) => o[i])));
      const mine = levels.get(l);
      const alone = mine.reduce((n, db, i) => n + (db > -6 && rest[i] < db - 8), 0) / TENTHS;
      return alone < 1 && likeness(mine, rest, Math.floor(l.from * TENTHS), Math.floor(l.to * TENTHS)) > SAME_EARS;
    });
  };
  for (let found = copies(); found.length; found = copies()) {
    found.sort((a, b) => voiceOf(a, perSecond).above - voiceOf(b, perSecond).above);
    found[0].role = 'copy';
  }
}

function sortLayers(layers, perSecond, seconds) {
  for (const l of layers) l.role = roleOf(l, perSecond);
  markCopies(layers, perSecond, seconds);
}

// Is this people talking on more than one microphone?
const isPodcast = (layers) => layers.filter((l) => l.role === 'talk').length > 1;

// ---------- Who is talking ----------

const TALK_JOIN = 0.6; // seconds of quiet that don't end someone's turn
const TALK_EDGE = [0.15, 0.35]; // seconds kept open before and after it

// Sets `turns` on each talking layer: when its own person talks, as [from, to]. A voice
// that only leaks in from the next chair is much quieter than that person's own.
function findTurns(layers, perSecond, seconds) {
  const talking = layers.filter((l) => l.role === 'talk');
  const loud = talking.map((l) => voiceOf(l, perSecond).loud);
  const near = Math.round(perSecond * 0.1);
  const levels = talking.map((l, n) => widest(l.peaks, near, Math.ceil(seconds * perSecond)).map((p) => p / loud[n]));
  const most = levels.length ? levels[0].map((_, i) => Math.max(...levels.map((x) => x[i]))) : [];
  talking.forEach((l, n) => {
    const heard = loudRuns(l.peaks, perSecond, l.from, l.to, { join: 0.05 });
    const own = heard.flatMap(([a, b]) => {
      const out = [];
      for (let i = Math.round(a * perSecond); i < Math.round(b * perSecond); i++) {
        if (levels[n][i] < most[i] * CLOSE_BY) continue;
        const last = out[out.length - 1];
        if (last && i / perSecond - last[1] < 0.5 / perSecond) last[1] = (i + 1) / perSecond;
        else out.push([i / perSecond, (i + 1) / perSecond]);
      }
      return out;
    });
    l.turns = joinedRuns(own, TALK_JOIN).filter(([a, b]) => b - a > 0.12);
  });
}

// The loudest within `near` steps of each.
function widest(peaks, near, length) {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++)
    for (let k = Math.max(0, i - near); k <= i + near; k++) if (peaks[k] > out[i]) out[i] = peaks[k];
  return out;
}

// Runs that overlap or lie closer than `join`, as one.
function joinedRuns(runs, join) {
  const out = [];
  for (const [a, b] of [...runs].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a - last[1] < join) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

const shared = (runs, a, b) => runs.reduce((sum, [x, y]) => sum + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);

// When this layer is only in the way, as [from, to]: its person isn't talking.
function quietTimes(l) {
  const out = [];
  let at = l.from;
  for (const [a, b] of [...l.turns.map(([x, y]) => [x - TALK_EDGE[0], y + TALK_EDGE[1]]), [l.to, l.to]]) {
    if (a - at > 0.4) out.push([at, a]);
    at = Math.max(at, b);
  }
  return out;
}

// How much of the talking each does, 0 to 1.
function shareOfTalk(l, layers) {
  const time = (x) => shared(x.turns || [], 0, Infinity);
  return (
    time(l) /
    Math.max(
      0.01,
      layers.reduce((sum, x) => sum + time(x), 0),
    )
  );
}

// ---------- What to cut ----------

// One person's slips. Where another talks through it, or it was only heard through the
// other's microphone, cutting would take out what that one says.
function slipsOf(l, talking, perSecond) {
  return slipCuts(l.words, l.peaks, perSecond, [l.from, l.to]).flatMap((c) => {
    const own = shared(l.turns, c.from, c.to);
    const others = talking.filter((x) => x !== l).map((x) => shared(x.turns, c.from, c.to));
    if (Math.max(0, ...others) > own) return [];
    return [others.some((s) => s > 0.25) ? { ...c, sure: false, over: true } : c];
  });
}

// Everything found, as planCuts gives it: a pause is one only when everyone is quiet.
function planTogether(layers, perSecond, how) {
  const talking = layers.filter((l) => l.role === 'talk');
  if (!talking.length) return [];
  const heard = layers.filter((l) => l.role === 'talk' || l.role === 'sound');
  const runs = joinedRuns(
    heard.flatMap((l) => loudRuns(l.peaks, perSecond, l.from, l.to)),
    0.25,
  );
  const range = [Math.min(...talking.map((l) => l.from)), Math.max(...talking.map((l) => l.to))];
  const known = talking.every((l) => l.words);
  const words = known ? talking.flatMap((l) => l.words).sort((a, b) => a.from - b.from) : null;
  const slips = how.slips && known ? talking.flatMap((l) => slipsOf(l, talking, perSecond)) : null;
  return cutsFrom({ runs, words, slips, range, how });
}
