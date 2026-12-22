'use strict';
// Small pictures of the clips in use, made in the background and kept in memory,
// so the viewer can follow the playhead while it is dragged. The exact frame
// replaces them once it stops.
const STRIP_BYTES = 300 << 20; // roughly 5 to 10 minutes of video around the playhead

const strips = new Map(); // stripKey -> { pictures: [JPEG bytes], bytes }

function stripWants() {
  if (view.mode === 'source')
    return src.m && canStrip(src.m) ? [{ m: src.m, from: 0, to: src.duration, at: src.time }] : [];
  return tl.clips
    .filter((c) => trackKind(c.track) === 'video' && !c.disabled && canStrip(c.m))
    .map((c) => ({
      m: c.m,
      from: Math.max(0, c.in - reachBefore(c)),
      to: Math.min(mediaLength(c.m), c.out + reachAfter(c)),
      at: c.in + tl.playhead - c.start,
    }));
}

async function makeStrip({ key, m, make }) {
  let pictures = [];
  try {
    pictures = await wc.strip({ path: m.path, ...make });
  } catch {
    // Kept as empty, so it isn't tried forever: exact frames still work.
  }
  strips.set(key, { pictures, bytes: pictures.reduce((n, p) => n + p.byteLength, 0) });
}

// Makes what is missing, one part at a time. Call it whenever the playhead or
// the edit changed. Playing and exporting go first.
const fillStrips = newestWins(async () => {
  for (;;) {
    if (activeMode().playing() || exp.job) return;
    const { next, drop } = planStrips(stripWants(), strips, STRIP_BYTES);
    if (!next) return;
    for (const key of drop) strips.delete(key);
    await makeStrip(next);
  }
});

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
    const strip = strips.get(overviewKey(m, near));
    if (strip && strip.pictures.length) return strip.pictures[0];
  }
  return null;
}

const hasStrip = (m, t) => !!stripBytes(m, t);

// The small picture at media time t, or null if it isn't there (yet).
async function stripPicture(m, t) {
  const bytes = stripBytes(m, t);
  if (!bytes) return null;
  return createImageBitmap(new Blob([bytes], { type: 'image/jpeg' })).catch(() => null);
}
