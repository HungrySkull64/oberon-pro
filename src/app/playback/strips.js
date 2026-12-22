'use strict';
// Pictures of the clips in use, made in the background and kept in memory, so
// the viewer can follow the playhead while it is dragged. The exact frame
// replaces them once it stops.
const LITTLE_MEMORY = navigator.deviceMemory < 8;
const STRIP_BYTES = (LITTLE_MEMORY ? 200 : 500) << 20; // a few minutes of video around the playhead
const OVERVIEW_BYTES = (LITTLE_MEMORY ? 60 : 200) << 20;

const strips = new Map(); // stripKey -> { pictures: [JPEG bytes], bytes }
const overview = { pictures: new Map(), bytes: 0 }; // overviewKey -> JPEG bytes, or null if there is none
let stripSize = 0; // the longest side of all of these

// How long making a part took last time, in seconds.
let partTook = 0;

function stripWants() {
  const now = activeMode().time();
  // While rewinding only what is still to come, first what can be ready before it is shown.
  const to = rewind.on ? now : Infinity;
  const at = rewind.on ? Math.max(0, now + partTook * pace.speed) : now;
  if (view.mode !== 'source') return videosWanted(0, to, at);
  return src.m && canStrip(src.m) ? [{ m: src.m, from: 0, to: Math.min(to, src.duration), at }] : [];
}

// Settings for the engine: pictures no bigger than the video itself.
function stripOptions(m, rate) {
  const { width, height } = m.info.video;
  return { path: m.path, longest: Math.round(Math.min(stripSize, Math.max(width, height))), ...rate };
}

const mayMakeStrips = () => (rewind.on || !activeMode().playing()) && !exp.job;

// Pictures of another size than the preview now wants are no use any more.
function checkStripSize() {
  if (stripSize === quality.dragging()) return;
  stripSize = quality.dragging();
  strips.clear();
  overview.pictures.clear();
  overview.bytes = 0;
}

// Racing over the timeline, or staying around one place? Making pictures takes the
// computer's time, which a fast drag needs for itself.
const HOME = 3; // seconds of video that count as the same place
const SETTLED = 300; // ms to be there
const home = { t: 0, since: -Infinity };
const racing = () => performance.now() - home.since < SETTLED;
const aMoment = () => pause(100);

// Call when the user moved the playhead to t (in either viewer).
function playheadMovedTo(t) {
  if (Math.abs(t - home.t) > HOME) Object.assign(home, { t, since: performance.now() });
}

// Can the pictures there are show the one place that is wanted now?
const stripsReady = () =>
  view.mode === 'source' ? hasStrip(src.m, src.time) : stripsCover(layersAt(tl.playhead), tl.playhead);

// What could not be made is kept as empty, so it isn't tried forever: exact
// frames still work.
const fillNear = newestWins(async () => {
  while (mayMakeStrips()) {
    if (racing()) {
      await aMoment();
      continue;
    }
    const { next, drop } = planStrips(stripWants(), strips, STRIP_BYTES);
    if (!next) return;
    for (const key of drop) strips.delete(key);
    const size = stripSize;
    const first = next.part * STRIP_PART;
    const began = performance.now();
    const pictures = await wc.strip(stripOptions(next.m, stripRate(next.m)), first, STRIP_PART).catch(() => []);
    partTook = (performance.now() - began) / 1000;
    if (size === stripSize) strips.set(next.key, { pictures, bytes: pictures.reduce((n, p) => n + p.byteLength, 0) });
  }
});

const fillOverview = newestWins(async () => {
  while (mayMakeStrips() && overview.bytes < OVERVIEW_BYTES) {
    if (racing() && stripsReady()) {
      await aMoment();
      continue;
    }
    const next = planOverview(stripWants(), overview.pictures);
    if (!next) return;
    const size = stripSize;
    const options = stripOptions(next.m, { fpsNum: 1, fpsDen: overviewStep(next.m) });
    const pictures = await wc.overview(options, next.at).catch(() => []);
    if (size !== stripSize) continue;
    next.at.forEach((n, i) => {
      const picture = pictures[i] && pictures[i].byteLength ? pictures[i] : null;
      overview.pictures.set(overviewKey(next.m, n), picture);
      overview.bytes += picture ? picture.byteLength : 0;
    });
  }
});

// Makes what is missing. Call it whenever the playhead or the edit changed.
// Playing and exporting go first.
function fillStrips() {
  checkStripSize();
  fillNear();
  fillOverview();
}

function stripBytes(m, t) {
  if (!m || !canStrip(m)) return null;
  const { part, index } = stripPlace(m, t);
  const strip = strips.get(stripKey(m, part));
  // Past the last picture (the media's length is often rounded up): hold it.
  return (strip && strip.pictures[Math.min(index, strip.pictures.length - 1)]) || overviewBytes(m, t);
}

// The overview's picture nearest to t, if there is one close by.
function overviewBytes(m, t) {
  const n = Math.floor(t / overviewStep(m));
  for (const near of [n, n + 1, n - 1]) {
    const picture = overview.pictures.get(overviewKey(m, near));
    if (picture) return picture;
  }
  return null;
}

const hasStrip = (m, t) => (isSequence(m) ? sequenceCovered(m, t, hasStrip) : !!stripBytes(m, t));

// Is there one, or will there be soon? Then an exact frame, which takes longer and
// keeps the computer busy, can wait until the playhead rests.
function expectsStrip(m, t) {
  if (isSequence(m)) return sequenceCovered(m, t, expectsStrip);
  if (hasStrip(m, t)) return true;
  return canStrip(m) && overview.pictures.get(overviewKey(m, Math.floor(t / overviewStep(m)))) !== null;
}

// The picture ready for media time t, or null if it isn't there (yet).
async function stripPicture(m, t) {
  if (isSequence(m)) return sequenceStrip(m, t);
  const bytes = stripBytes(m, t);
  if (!bytes) return null;
  return createImageBitmap(new Blob([bytes], { type: 'image/jpeg' })).catch(() => null);
}
