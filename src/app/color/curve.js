'use strict';
// Curves as data. A curve is kept as text, "0 0, 40 55, 100 100": its points, each
// how far along and how high, 0 to 100, from left to right. Text can be compared,
// saved and keyframed like any other value. No page elements here
// (test/color.test.js); curve-editor.js draws them.
//
// A tone curve says how bright each brightness becomes. A ring curve goes around
// the colors, so its right end meets its left; 50 leaves a color as it is, and with
// no points it does nothing.

const PLAIN_TONE = '0 0, 100 100';

function readCurve(text) {
  return String(text || '')
    .split(',')
    .map((p) => p.trim().split(/\s+/).map(Number))
    .filter((p) => p.length === 2 && p.every(Number.isFinite))
    .sort((a, b) => a[0] - b[0]);
}

const ofHundred = (v) => Math.max(0, Math.min(100, v));
const writeCurve = (points) => points.map((p) => p.map((v) => +ofHundred(v).toFixed(1)).join(' ')).join(', ');

// How steep the line is at each point: level at every turn, so it never swings
// past the points it goes through.
function curveSlopes(p) {
  const rise = p.slice(1).map((b, i) => (b[1] - p[i][1]) / Math.max(1e-6, b[0] - p[i][0]));
  return p.map((_, i) => {
    if (i === 0) return rise[0];
    if (i === p.length - 1) return rise[i - 1];
    const [a, b] = [rise[i - 1], rise[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
}

// The smooth line through a curve's points: a function from along to height.
function curveLine(text, ring) {
  let p = readCurve(text);
  if (!p.length) return ring ? () => 50 : (x) => x;
  if (ring) p = [-100, 0, 100].flatMap((by) => p.map(([x, y]) => [x + by, y]));
  if (p.length === 1) return () => p[0][1];
  const slope = curveSlopes(p);
  return (x) => {
    if (x <= p[0][0]) return p[0][1];
    const i = p.findIndex((q) => q[0] > x) - 1;
    if (i < 0) return p[p.length - 1][1];
    const [[x0, y0], [x1, y1]] = [p[i], p[i + 1]];
    const w = x1 - x0;
    const s = (x - x0) / w;
    const r = 1 - s;
    return ofHundred(
      y0 * r * r * (1 + 2 * s) + y1 * s * s * (3 - 2 * s) + w * s * r * (slope[i] * r - slope[i + 1] * s),
    );
  };
}

// The curve part of the way (0..1) from one to another, for keyframes.
function mixCurves(a, b, part, ring) {
  if (a === b) return a;
  const lines = [a, b].map((text) => curveLine(text, ring));
  const along = [...readCurve(a), ...readCurve(b)].map((p) => p[0]).sort((x, y) => x - y);
  const places = along.filter((x, i) => i === 0 || x - along[i - 1] > 0.5);
  return writeCurve(places.map((x) => [x, lines[0](x) + (lines[1](x) - lines[0](x)) * part]));
}

// ---------- Changing points ----------

const CURVE_GAP = 1; // points stay at least this far apart
const RING_HOLD = 9; // how far from a new point on a ring the rest is held still

// Adds a point; gives { points, at }, `at` its place in the list.
function withCurvePoint(points, [x, y], ring, line) {
  const near = (a, by) => points.some((p) => Math.abs(p[0] - a) < by);
  const extra = [];
  // On a ring, points either side keep the change to the colors around it.
  if (ring)
    for (const side of [x - RING_HOLD, x + RING_HOLD]) {
      const a = (side + 100) % 100;
      if (!near(a, RING_HOLD)) extra.push([a, line(a)]);
    }
  const added = [x, y];
  const all = [...points, ...extra, added].sort((a, b) => a[0] - b[0]);
  return { points: all, at: all.indexOf(added) };
}

// Moves point `at`, never past the ones beside it.
function movedCurvePoint(points, at, [x, y]) {
  const lo = at ? points[at - 1][0] + CURVE_GAP : 0;
  const hi = at < points.length - 1 ? points[at + 1][0] - CURVE_GAP : 100;
  const to = [Math.max(lo, Math.min(hi, x)), ofHundred(y)];
  return points.map((p, i) => (i === at ? to : p));
}

// Takes a point away. A tone curve keeps at least its two ends.
function withoutCurvePoint(points, at, ring) {
  return !ring && points.length <= 2 ? points : points.filter((p, i) => i !== at);
}

// ---------- Tables for the graphics card (see gpu-tools.js) ----------

const CURVE_STEPS = 256;

// Four values for every step along, from make(along 0..100, step).
function curveTable(id, make) {
  return {
    id,
    size: [CURVE_STEPS, 1, 1],
    data: () => {
      const data = new Float32Array(CURVE_STEPS * 4);
      for (let i = 0; i < CURVE_STEPS; i++) data.set(make((i / (CURVE_STEPS - 1)) * 100), i * 4);
      return data;
    },
  };
}

// What brightness each of red, green and blue becomes: the curve for all, then its own.
function toneTable({ all, red, green, blue }) {
  const lines = [all, red, green, blue].map((text) => curveLine(text));
  return curveTable(`tone|${all}|${red}|${green}|${blue}`, (x) => {
    const y = lines[0](x);
    return [...lines.slice(1).map((line) => line(y) / 100), 1];
  });
}

// For every color around the ring: how far to turn, saturate and lighten it, -1..1.
function ringTable({ hue, sat, light }) {
  const lines = [hue, sat, light].map((text) => curveLine(text, true));
  return curveTable(`ring|${hue}|${sat}|${light}`, (x) => [...lines.map((line) => line(x) / 50 - 1), 1]);
}
