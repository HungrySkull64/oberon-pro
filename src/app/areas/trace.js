'use strict';
// Lines made into areas (loops.js): one drawn freely with the mouse, and the edge of an
// outline from picking a subject (subject/reel.js), for the magic wand. Both become as few
// points as follow them closely, so that they are easy to change afterwards. No page
// elements here (test/areas.test.js). Places are [x, y] in percent of the picture.

// How far the line may be off, in percent of the picture's height: straight lines from point
// to point to begin with, and the round ones they become in the end.
const OFF_AT_FIRST = 1.5;
const OFF_AT_LAST = { drawn: 0.35, wand: 0.7 };
const SHARP = { reach: 1.8, turn: 50 }; // a turn of so many degrees within so many percent

const far = (a, b, shape) => Math.hypot((a[0] - b[0]) * shape, a[1] - b[1]);

// How far p is from the straight line between a and b.
function besideLine(p, a, b, shape) {
  const [dx, dy] = [(b[0] - a[0]) * shape, b[1] - a[1]];
  const [px, py] = [(p[0] - a[0]) * shape, p[1] - a[1]];
  const long = dx * dx + dy * dy;
  const along = long ? Math.max(0, Math.min(1, (px * dx + py * dy) / long)) : 0;
  return Math.hypot(px - along * dx, py - along * dy);
}

// Which of the places from `first` to `last` are needed, both of those included.
function neededBetween(line, first, last, shape) {
  const needed = [first];
  const stretches = [[first, last]];
  while (stretches.length) {
    const [a, b] = stretches.pop();
    let [most, at] = [OFF_AT_FIRST, -1];
    for (let i = a + 1; i < b; i++) {
      const off = besideLine(line[i], line[a], line[b], shape);
      if (off > most) [most, at] = [off, i];
    }
    if (at < 0) needed.push(b);
    else stretches.push([at, b], [a, at]); // the nearer half next, so they come in order
  }
  return needed;
}

// Does the line turn a corner at i? It looks a little way along both sides.
function isCorner(line, i, shape, closed) {
  const n = line.length;
  const reached = (step) => {
    let k = i;
    for (let gone = 0; gone < n; gone++) {
      const next = k + step;
      if (!closed && (next < 0 || next >= n)) break;
      k = (next + n) % n;
      if (far(line[k], line[i], shape) >= SHARP.reach) break;
    }
    return line[k];
  };
  const way = (a, b) => Math.atan2(b[1] - a[1], (b[0] - a[0]) * shape);
  const turn = Math.abs(way(reached(-1), line[i]) - way(line[i], reached(1)));
  return (Math.min(turn, 2 * Math.PI - turn) * 180) / Math.PI > SHARP.turn;
}

// The place of the line from `a` to `b` that is furthest from the curve between them, if that
// is too far, or -1.
const CURVE_PARTS = 12;
function furthestOff(line, a, b, curve, shape, least) {
  const bent = Array.from({ length: CURVE_PARTS + 1 }, (_, i) => placeAlong(curve, i / CURVE_PARTS));
  let [most, at] = [least, -1];
  for (let i = a + 1; i < b; i++) {
    let off = Infinity;
    for (let k = 0; k < CURVE_PARTS; k++) off = Math.min(off, besideLine(line[i], bent[k], bent[k + 1], shape));
    if (off > most) [most, at] = [off, i];
  }
  return at;
}

// Adds places to `needed` until the curves through them follow the line.
const REFINED_MOST = 12; // times
function closelyFollowed(line, needed, point, { shape, closed, least }) {
  for (let times = 0; times < REFINED_MOST; times++) {
    const curves = loopCurves(needed.map(point), shape);
    if (!closed) curves.pop();
    const more = curves.map((curve, k) =>
      furthestOff(line, needed[k], needed[k + 1] ?? line.length - 1, curve, shape, least),
    );
    if (more.every((i) => i < 0)) break;
    needed = [...needed, ...more.filter((i) => i >= 0)].sort((a, b) => a - b);
  }
  return needed.map(point);
}

// The points of a line drawn freely. `closed`: its end meets its start.
function pointsAlong(line, shape, closed, least = OFF_AT_LAST.drawn) {
  const point = (i) => ({ x: line[i][0], y: line[i][1], round: !isCorner(line, i, shape, closed) });
  if (!closed)
    return closelyFollowed(line, neededBetween(line, 0, line.length - 1, shape), point, { shape, closed, least });
  const furthest = () =>
    line.reduce((best, p, i) => (far(p, line[0], shape) > far(line[best], line[0], shape) ? i : best), 0);
  // It starts at the place furthest from where it was begun, which is one it needs.
  const start = furthest();
  line = [...line.slice(start), ...line.slice(0, start)];
  const half = furthest();
  const ring = [...line, line[0]];
  const needed = [
    ...neededBetween(ring, 0, half, shape),
    ...neededBetween(ring, half, line.length, shape).slice(1, -1),
  ];
  return closelyFollowed(ring, needed, point, { shape, closed, least });
}

// ---------- The edge of an outline ----------

// Which sides of a square of four cells (top, right, bottom, left) the edge comes in and goes
// out by, for each way its corners can be inside: 1 top left, 2 top right, 4 bottom right,
// 8 bottom left, added up. The inside is always on the same hand, so holes go round the
// other way.
const EDGE_WAYS = ['', 'LT', 'TR', 'LR', 'RB', 'LT RB', 'TB', 'LB', 'BL', 'BT', 'TR BL', 'BR', 'RL', 'RT', 'TL', ''];

// Every edge of an outline as a ring of places, 0 to 100 over its picture.
function edgesOf(outline) {
  const side = Math.sqrt(outline.length);
  // One row of nothing all around it, so an edge at the picture's own edge closes too.
  const level = (x, y) => (x < 0 || y < 0 || x >= side || y >= side ? 0 : outline[y * side + x]);
  const wide = side + 2;
  const id = (x, y, down) => 2 * ((y + 1) * wide + x + 1) + down; // a side, by its first corner
  const places = new Map();
  const next = new Map();
  const cross = (x, y, down) => {
    const key = id(x, y, down);
    if (!places.has(key)) {
      const [a, b] = [level(x, y), level(x + 1 - down, y + down)];
      const part = (EDGE_LEVEL - a) / (b - a);
      places.set(
        key,
        [x + 0.5 + (down ? 0 : part), y + 0.5 + (down ? part : 0)].map((v) => (v / side) * 100),
      );
    }
    return key;
  };
  for (let y = -1; y < side; y++)
    for (let x = -1; x < side; x++) {
      const corners = [level(x, y), level(x + 1, y), level(x + 1, y + 1), level(x, y + 1)];
      const kind = corners.reduce((sum, v, i) => sum + (v > EDGE_LEVEL ? 1 << i : 0), 0);
      const sides = { T: [x, y, 0], R: [x + 1, y, 1], B: [x, y + 1, 0], L: [x, y, 1] };
      for (const [from, to] of EDGE_WAYS[kind].match(/[A-Z]{2}/g) || [])
        next.set(cross(...sides[from]), cross(...sides[to]));
    }
  return ringsOf(next).map((ring) => ring.map((key) => places.get(key)));
}

// Rings from what comes after what. It empties `next`.
function ringsOf(next) {
  const rings = [];
  while (next.size) {
    const ring = [];
    let [at] = next.keys();
    while (next.has(at)) {
      ring.push(at);
      const to = next.get(at);
      next.delete(at);
      at = to;
    }
    rings.push(ring);
  }
  return rings;
}

// The ring without the small steps that the outline's cells leave in it. Where it runs along
// the picture's edge it stays there.
const EVENED = 2; // places on both sides
const evenedOut = (ring) =>
  ring.map((place, i) => {
    if (place.some((v) => v <= EDGE_NEAR || v >= 100 - EDGE_NEAR)) return place;
    const near = Array.from({ length: 2 * EVENED + 1 }, (__, k) => ring.at((i + k - EVENED) % ring.length));
    return [0, 1].map((d) => near.reduce((sum, p) => sum + p[d], 0) / near.length);
  });

const PIECE_LEAST = 0.01; // pieces and holes smaller than this share of the largest go
const ringSize = (ring) =>
  Math.abs(
    ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0),
  );

// An outline as an area, whose pieces run the way drawn ones do (withDrawn in loops.js) and
// holes the other. `place`: where a place on the outline's picture is on the one the
// area is for; `shape` is that one's.
function loopsAround(outline, place, shape) {
  const rings = edgesOf(outline).map((ring) => ({ ring, size: ringSize(ring) }));
  const least = Math.max(0, ...rings.map((r) => r.size)) * PIECE_LEAST;
  const loops = rings
    .filter(({ ring, size }) => size > least && ring.length > 8)
    .sort((a, b) => b.size - a.size)
    .slice(0, LOOPS_MOST)
    .map(({ ring }) => pointsAlong(evenedOut(ring).reverse().map(place), shape, true, OFF_AT_LAST.wand))
    .filter((loop) => loop.length >= 3);
  while (isTooDetailed(loops)) loops.pop(); // the smallest
  return loops;
}
