'use strict';
// Which pictures to have ready for scrubbing (strips.js makes and shows them).
// Near the playhead that is every frame, made in parts of a few seconds. Long
// clips also get an overview: single pictures spread over all of it, so dragging
// far shows something right away. No page elements here.
const STRIP_PART = 150; // pictures in a part
const STRIP_FPS = 30; // at most this many pictures a second

// These can be see-through, which JPEGs can't: they always use exact frames.
const SEE_THROUGH = new Set(['prores', 'qtrle', 'png']);

const canStrip = (m) => {
  const v = m.info && m.info.video;
  return !!v && m.kind === 'video' && !m.missing && !SEE_THROUGH.has(v.codec);
};

// ---------- Every frame, near the playhead ----------

// Pictures a second, as a fraction: every frame, or every second one at 60 fps.
function stripRate(m) {
  const { fpsNum, fpsDen } = m.info.video;
  return { fpsNum, fpsDen: fpsDen * Math.ceil(fpsNum / fpsDen / STRIP_FPS - 0.01) };
}

// Where the picture for media time t is: which part, and which one in it.
function stripPlace(m, t) {
  const { fpsNum, fpsDen } = stripRate(m);
  const n = Math.max(0, Math.floor((t * fpsNum) / fpsDen + 1e-6));
  return { part: Math.floor(n / STRIP_PART), index: n % STRIP_PART };
}

const stripKey = (m, part) => `${m.path}|${part}`;

// Every part the wants cover, by key: { key, m, part, away }, away being how many
// seconds it is from the playhead.
// wants: [{ m, from, to, at }], the stretch of media used and where the playhead
// is in it (outside the stretch when it is elsewhere), all in media time.
function wantedParts(wants) {
  const out = new Map();
  for (const { m, from, to, at } of wants) {
    const { fpsNum, fpsDen } = stripRate(m);
    const length = (STRIP_PART * fpsDen) / fpsNum;
    const last = stripPlace(m, Math.max(from, to - 0.5 / STRIP_FPS)).part;
    for (let part = stripPlace(m, from).part; part <= last; part++) {
      const away = Math.max(0, part * length - at, at - (part + 1) * length);
      const key = stripKey(m, part);
      if (!out.has(key) || out.get(key).away > away) out.set(key, { key, m, part, away });
    }
  }
  return out;
}

// What to make next, and which parts to forget to make room for it.
// held: Map of key -> { bytes }. next is null when there is nothing (worth) making.
function planStrips(wants, held, limit) {
  const wanted = wantedParts(wants);
  let next = null;
  for (const p of wanted.values()) if (!held.has(p.key) && (!next || p.away < next.away)) next = p;
  if (!next) return { next, drop: [] };
  let bytes = 0;
  for (const h of held.values()) bytes += h.bytes;
  const away = (key) => (wanted.has(key) ? wanted.get(key).away : Infinity);
  const farthest = [...held.keys()].filter((k) => away(k) > next.away).sort((a, b) => away(b) - away(a));
  const drop = [];
  while (bytes >= limit && farthest.length) {
    const key = farthest.shift();
    bytes -= held.get(key).bytes;
    drop.push(key);
  }
  return bytes < limit ? { next, drop } : { next: null, drop: [] };
}

// ---------- The overview ----------

const OVERVIEW_FROM = 6; // seconds a clip must last to get one
const OVERVIEW_MOST = 900; // pictures in one
const OVERVIEW_BATCH = 4; // made at the same time
const OVERVIEW_ROUGH = 32; // first, one picture for so many
const RUN_FIRST = 4; // pictures in the first runs tried

// Whole seconds between a clip's overview pictures.
const overviewStep = (m) => Math.max(2, Math.ceil(mediaLength(m) / OVERVIEW_MOST));
const overviewKey = (m, n) => `${m.path}|overview${n}`;

// Making pictures in runs, a stretch of the file at a time, is mostly much quicker
// for each, but not when the file is nearly all keyframes. So runs get longer as long
// as they pay off. pace: { run, single }, the pictures in a run now and the ms that one
// picture made by itself took.
const firstPace = () => ({ run: RUN_FIRST, single: Infinity });

// The pace after `count` pictures took `ms` in all, made in runs of `run`.
function nextPace(pace, run, count, ms) {
  const each = ms / count;
  if (run === 1) return { ...pace, single: each };
  return { ...pace, run: each > pace.single ? 1 : Math.min(OVERVIEW_ROUGH, run * 2) };
}

// The next overview pictures to make, all of one clip: { m, at: [picture numbers], run },
// `run` in a row from each number on, or null. First those around the playhead; then
// each round halves the gaps. Once there is a rough one everywhere, runs fill it in,
// from the playhead outwards.
function planOverview(wants, held, paceOf = firstPace) {
  const missing = [];
  for (const { m, from, to, at } of wants) {
    if (mediaLength(m) < OVERVIEW_FROM) continue;
    const step = overviewStep(m);
    for (let n = Math.floor(from / step); n * step < to; n++) {
      if (held.has(overviewKey(m, n))) continue;
      const away = Math.abs(n * step - at);
      missing.push({ m, n, away, order: away <= step ? -1 : n ? 1 / (n & -n) : 0 });
    }
  }
  if (!missing.length) return null;
  missing.sort((a, b) => a.order - b.order);
  const { m, order } = missing[0];
  const same = missing.filter((p) => p.m.path === m.path);
  const run = order > 1 / OVERVIEW_ROUGH ? paceOf(m).run : 1;
  if (run > 1) same.sort((a, b) => a.away - b.away);
  const starts = new Set(same.map((p) => p.n - (p.n % run)));
  return { m, at: [...starts].slice(0, OVERVIEW_BATCH), run };
}
