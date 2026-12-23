'use strict';
// Speed that changes inside a clip. `ramp` on a clip is a list of { t, v }: at second t
// of the media it plays at speed v. In between, the speed glides from one to the next;
// before the first and after the last it stays as it is. Times are the media's, so a
// ramp stays on its moment when the clip is moved, trimmed or cut. A ramp is always
// replaced, never changed in place. No page elements here (test/ramp.test.js).

// The glide between two points: `x` of its time has gone by, and this much of the way
// from one speed to the other is behind it, added up from the start.
const glided = (x) => x * x * x - (x * x * x * x) / 2;
const glide = (x) => x * x * (3 - 2 * x);

// A ramp as stretches between its points: { s, v, from } to { s2, v2, to }, s being
// seconds of the media and from and to the seconds it takes to play until there.
const rampSpans = new WeakMap();
function spansOf(ramp) {
  if (rampSpans.has(ramp)) return rampSpans.get(ramp);
  let from = 0;
  const spans = ramp.slice(1).map((p, i) => {
    const { t: s, v } = ramp[i];
    const to = from + (2 * (p.t - s)) / (v + p.v); // its average speed is halfway
    const span = { s, v, from, s2: p.t, v2: p.v, to };
    from = to;
    return span;
  });
  rampSpans.set(ramp, spans);
  return spans;
}

const placeInSpan = ({ s, v, from, v2, to }, x) => s + (to - from) * (v * x + (v2 - v) * glided(x));

// The seconds it takes to play from the ramp's first point to second s of the media.
function rampTime(ramp, s) {
  const [first, last] = [ramp[0], ramp.at(-1)];
  if (s <= first.t) return (s - first.t) / first.v;
  const spans = spansOf(ramp);
  if (s >= last.t) return (spans.at(-1)?.to ?? 0) + (s - last.t) / last.v;
  const span = spans.find((p) => s <= p.s2);
  // Newton's method, kept between two bounds that close in on it.
  let [low, high] = [0, 1];
  let x = (s - span.s) / (span.s2 - span.s);
  const long = span.to - span.from;
  for (let i = 0; i < 60; i++) {
    const off = placeInSpan(span, x) - s;
    if (Math.abs(off) < 1e-13) break;
    if (off > 0) high = x;
    else low = x;
    const next = x - off / (long * (span.v + (span.v2 - span.v) * glide(x)));
    x = next > low && next < high ? next : (low + high) / 2;
  }
  return span.from + x * long;
}

// The other way round: where in the media it is after so many seconds, and how fast.
function rampAt(ramp, seconds) {
  const [first, last] = [ramp[0], ramp.at(-1)];
  if (seconds <= 0) return { s: first.t + seconds * first.v, v: first.v };
  const spans = spansOf(ramp);
  const end = spans.at(-1)?.to ?? 0;
  if (seconds >= end) return { s: last.t + (seconds - end) * last.v, v: last.v };
  const span = spans.find((p) => seconds <= p.to);
  const x = (seconds - span.from) / (span.to - span.from);
  return { s: placeInSpan(span, x), v: span.v + (span.v2 - span.v) * glide(x) };
}

// ---------- Shapes ----------

// A ramp for a clip of any length is a shape: [{ at, v }], `at` being how far into the
// clip it is, 0 to 1, the way it plays.
const RAMP_GAP = 0.002; // points are at least this far apart

const RAMP_SHAPES = [
  { name: 'Slow moment', moment: 0.25, about: 'Slows down around the playhead' },
  { name: 'Fast moment', moment: 4, about: 'Speeds up around the playhead' },
  { name: 'Slow to fast', ends: [0.5, 2], about: 'Speeds up from start to end' },
  { name: 'Fast to slow', ends: [2, 0.5], about: 'Slows down from start to end' },
  { name: 'Rush in and out', ends: [4, 4], moment: 0.5, about: 'Fast at both ends, slow around the playhead' },
];

const MOMENT_HOLD = 0.4; // seconds of the media at the moment's own speed, on each side
const MOMENT_GLIDE = 0.6; // and to get there

// One of RAMP_SHAPES for a clip that uses `seconds` of its media. `at`: where the
// playhead is in it.
function rampShape({ moment, ends = [1, 1] }, seconds, at = 0.5) {
  if (!moment) return ends.map((v, i) => ({ at: i, v }));
  const hold = Math.min(0.1, MOMENT_HOLD / seconds);
  const away = hold + Math.min(0.2, MOMENT_GLIDE / seconds);
  const points = [
    { at: at - away, v: ends[0] },
    { at: at - hold, v: moment },
    { at: at + hold, v: moment },
    { at: at + away, v: ends[1] },
  ];
  return points.filter((p) => p.at >= 0 && p.at <= 1);
}

// A shape laid over [from, to] of the media, and back. `back`: it plays backwards.
function rampOver(shape, [from, to], back) {
  const points = shape.map(({ at, v }) => ({ t: back ? to - at * (to - from) : from + at * (to - from), v }));
  return back ? points.reverse() : points;
}

function shapeOver(ramp, [from, to], back) {
  const points = ramp.map(({ t, v }) => ({ at: (back ? to - t : t - from) / (to - from), v }));
  return back ? points.reverse() : points;
}
