'use strict';
// Which small pictures to have ready for scrubbing (strips.js makes and shows
// them). A clip's pictures are made in parts of a few seconds, the ones nearest
// the playhead first. Long clips also get an overview: single pictures spread over
// all of it, so dragging far shows something right away. No page elements here.
const STRIP_PART = 150; // pictures in a part
const STRIP_FPS = 30; // at most this many pictures a second

// These can be see-through, which JPEGs can't: they always use exact frames.
const SEE_THROUGH = new Set(['prores', 'qtrle', 'png']);

const canStrip = (m) => {
  const v = m.info && m.info.video;
  return !!v && m.kind !== 'image' && !m.missing && !SEE_THROUGH.has(v.codec);
};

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

const NEAR = 10; // seconds: parts this near the playhead come before the overview
const OVERVIEW_FROM = 30; // seconds a clip must last to get an overview
const OVERVIEW_MOST = 300; // pictures in one

// Whole seconds between a clip's overview pictures.
const overviewStep = (m) => Math.max(2, Math.ceil(mediaLength(m) / OVERVIEW_MOST));
const overviewKey = (m, n) => `${m.path}|overview${n}`;

// A clip's overview pictures from `from` to `to`, wanted right after the parts near
// the playhead. Each round halves the gaps, so the whole clip is covered soon.
function overviewParts({ m, from, to }) {
  const out = [];
  if (mediaLength(m) < OVERVIEW_FROM) return out;
  const step = overviewStep(m);
  for (let n = Math.floor(from / step); n * step < to; n++) {
    const round = n ? 1 / (n & -n) : 0;
    const make = { fpsNum: 1, fpsDen: step, first: n, count: 1, rough: true };
    out.push({ key: overviewKey(m, n), m, away: NEAR + round, make });
  }
  return out;
}

// A clip's parts from `from` to `to`, with how many seconds each is from `at`.
function nearParts({ m, from, to, at }) {
  const out = [];
  const rate = stripRate(m);
  const length = (STRIP_PART * rate.fpsDen) / rate.fpsNum;
  const last = stripPlace(m, Math.max(from, to - 0.5 / STRIP_FPS)).part;
  for (let part = stripPlace(m, from).part; part <= last; part++) {
    const away = Math.max(0, part * length - at, at - (part + 1) * length);
    out.push({ key: stripKey(m, part), m, away, make: { ...rate, first: part * STRIP_PART, count: STRIP_PART } });
  }
  return out;
}

// Everything the wants cover, by key: { key, m, away, make }, the lowest `away`
// first, `make` being what the engine is asked for.
// wants: [{ m, from, to, at }], the stretch of media used and where the playhead
// is in it (outside the stretch when it is elsewhere), all in media time.
function wantedParts(wants) {
  const out = new Map();
  for (const want of wants) {
    for (const p of [...nearParts(want), ...overviewParts(want)]) {
      if (!out.has(p.key) || out.get(p.key).away > p.away) out.set(p.key, p);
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
