'use strict';
// Areas drawn by hand, as data. An area is kept as text, "10 20, 60 20 r, 40 80; …": loops
// of points, each how far across and down the clip's picture in percent, with an r where
// the line runs round through it rather than turning a corner. Text can be compared, saved
// and keyframed like any other value. No page elements here (test/areas.test.js);
// mask.js draws them for effects and area-edit.js on the picture.
//
// A point is { x, y, round }. Lists and points are replaced, never changed. `shape` is the
// picture's width over its height, for what goes by true lengths.

// More than anyone draws; a file with more is not from this app. Whatever makes an area keeps
// to it (isTooDetailed), or it would be gone when the project is opened again.
const LOOPS_MOST = 500;
const LOOP_POINTS_MOST = 6000; // in all loops together
const LOOP_REACH = [-100, 200]; // how far beside the picture a point can be

const POINT_TEXT = /^(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)( r)?$/;
const withinReach = (v) => Math.max(LOOP_REACH[0], Math.min(LOOP_REACH[1], v));

function readLoops(text) {
  if (!text) return [];
  return text.split('; ').map((loop) =>
    loop.split(', ').map((p) => {
      const [, x, y, round] = POINT_TEXT.exec(p);
      return { x: withinReach(+x), y: withinReach(+y), round: !!round };
    }),
  );
}

const pointText = ({ x, y, round }) =>
  `${+withinReach(x).toFixed(2)} ${+withinReach(y).toFixed(2)}${round ? ' r' : ''}`;
const writeLoops = (loops) => loops.map((loop) => loop.map(pointText).join(', ')).join('; ');

const isTooDetailed = (loops) => loops.length > LOOPS_MOST || loops.flat().length > LOOP_POINTS_MOST;

// Is this the text of an area? It may come from someone else's project.
function isLoops(text) {
  if (text === '') return true;
  if (typeof text !== 'string' || text.length > LOOP_POINTS_MOST * 24) return false;
  const loops = text.split('; ').map((loop) => loop.split(', '));
  if (isTooDetailed(loops)) return false;
  return loops.every((loop) => loop.length >= 3 && loop.every((p) => POINT_TEXT.test(p)));
}

// ---------- The line through the points ----------

const EDGE_NEAR = 0.5; // percent: this near the picture's edge, or beyond it, is on it
const edgesAt = ({ x, y }) => [x, y, 100 - x, 100 - y].map((v) => v <= EDGE_NEAR);
// Does the line from a to b run along one of its edges?
const alongEdge = (a, b) => edgesAt(a).some((on, i) => on && edgesAt(b)[i]);
const around1 = (loop, i) => [loop[(i + loop.length - 1) % loop.length], loop[(i + 1) % loop.length]];

// Which way the line goes through point i, one long, or null at a corner. Along the
// picture's edge every point is a corner, as the line there is only its end.
function wayThrough(loop, i, shape) {
  const [before, after] = around1(loop, i);
  const p = loop[i];
  if (!p.round || alongEdge(before, p) || alongEdge(p, after)) return null;
  const [dx, dy] = [(after.x - before.x) * shape, after.y - before.y];
  const long = Math.hypot(dx, dy);
  return long ? [dx / long / shape, dy / long] : null;
}

// A loop as Bézier curves: [[from, pull, pull, to], …], places as [x, y].
function loopCurves(loop, shape) {
  const ways = loop.map((_, i) => wayThrough(loop, i, shape));
  return loop.map((a, i) => {
    const k = (i + 1) % loop.length;
    const b = loop[k];
    const third = Math.hypot((b.x - a.x) * shape, b.y - a.y) / 3;
    const pull = (p, way, by) => (way ? [p.x + way[0] * by, p.y + way[1] * by] : [p.x, p.y]);
    return [[a.x, a.y], pull(a, ways[i], third), pull(b, ways[k], -third), [b.x, b.y]];
  });
}

// The place `part` (0..1) of the way along a curve.
function placeAlong([a, b, c, d], part) {
  const rest = 1 - part;
  const weights = [rest ** 3, 3 * rest * rest * part, 3 * rest * part * part, part ** 3];
  return [0, 1].map((i) => a[i] * weights[0] + b[i] * weights[1] + c[i] * weights[2] + d[i] * weights[3]);
}

// The loop with its line carried on beyond the picture wherever it runs along the edge, so
// that a soft edge isn't soft there too.
const BEYOND = 60; // percent
function pastEdges(loop) {
  const out = (v) => (v <= EDGE_NEAR ? Math.min(v, -BEYOND) : v >= 100 - EDGE_NEAR ? Math.max(v, 100 + BEYOND) : v);
  return loop.flatMap((p, i) => {
    const [before, after] = around1(loop, i).map((q) => alongEdge(p, q));
    if (!before && !after) return [p];
    const far = { x: out(p.x), y: out(p.y), round: false };
    const near = { ...p, round: false };
    if (before && after) return [far];
    return before ? [far, near] : [near, far];
  });
}

// ---------- Where things are ----------

// The middle of the box around all of it, [x, y].
function loopsMiddle(loops) {
  const middle = (vs) => (Math.min(...vs) + Math.max(...vs)) / 2;
  return [middle(loops.flat().map((p) => p.x)), middle(loops.flat().map((p) => p.y))];
}

// The place on the lines nearest to [x, y]: { loop, after, part }, that far along the curve
// after point `after`.
const LOOK_STEPS = 24;
function nearestOnLoops(loops, [x, y], shape) {
  let best = null;
  loops.forEach((points, loop) =>
    loopCurves(points, shape).forEach((curve, after) => {
      for (let i = 0; i <= LOOK_STEPS; i++) {
        const [px, py] = placeAlong(curve, i / LOOK_STEPS);
        const far = Math.hypot((px - x) * shape, py - y);
        if (!best || far < best.far) best = { loop, after, part: i / LOOK_STEPS, far };
      }
    }),
  );
  return best;
}

// ---------- Changing them ----------

const withLoop = (loops, at, change) => loops.flatMap((loop, i) => (i === at ? change(loop) : [loop]));
const movedLoops = (loops, [dx, dy]) => loops.map((loop) => loop.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })));
const withPoint = (loops, { loop, point }, change) =>
  withLoop(loops, loop, (points) => [points.map((p, i) => (i === point ? { ...p, ...change } : p))]);

// Without one point, or without the whole loop if too little would be left of it.
const withoutPoint = (loops, { loop, point }) =>
  withLoop(loops, loop, (points) => (points.length > 3 ? [points.filter((_, i) => i !== point)] : []));

// With another point on the line, after point `after` of that loop.
function withPointOnLine(loops, { loop, after, part }, shape) {
  return withLoop(loops, loop, (points) => {
    if (after >= points.length) return [points];
    const [x, y] = placeAlong(loopCurves(points, shape)[after], part);
    const round = points[after].round || points[(after + 1) % points.length].round;
    return [[...points.slice(0, after + 1), { x, y, round }, ...points.slice(after + 1)]];
  });
}

// ---------- From one to another, for keyframes ----------

const loopSize = (loop) =>
  loop.reduce((sum, p, i) => sum + p.x * around1(loop, i)[1].y - around1(loop, i)[1].x * p.y, 0) / 2;

// The loop as `n` corners, evenly spread along its line.
function evenly(loop, n) {
  const line = loopCurves(loop, 1).flatMap((curve) =>
    Array.from({ length: LOOK_STEPS }, (_, i) => placeAlong(curve, i / LOOK_STEPS)),
  );
  line.push(line[0]);
  const lengths = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]));
  const all = lengths.reduce((a, b) => a + b, 0);
  let [i, passed] = [0, 0];
  return Array.from({ length: n }, (_, k) => {
    const want = (all * k) / n;
    while (i < lengths.length - 1 && passed + lengths[i] < want) passed += lengths[i++];
    const part = lengths[i] ? (want - passed) / lengths[i] : 0;
    const [x, y] = [0, 1].map((d) => line[i][d] + (line[i + 1][d] - line[i][d]) * part);
    return { x, y, round: false };
  });
}

// The points of loop b in the order that takes a's the least far. With very many points it
// looks at some of them only, as this is done for every picture.
const TURNS_MOST = 300;
function turnedToFit(a, b) {
  const n = a.length;
  const step = Math.ceil(n / TURNS_MOST);
  const some = a.map((p, i) => [p, i]).filter(([, i]) => i % step === 0);
  const [ma, mb] = [loopsMiddle([a]), loopsMiddle([b])];
  const farAt = (turn) =>
    some.reduce((sum, [p, i]) => {
      const q = b[(i + turn) % n];
      return sum + (p.x - ma[0] - q.x + mb[0]) ** 2 + (p.y - ma[1] - q.y + mb[1]) ** 2;
    }, 0);
  let best = { turn: 0, far: farAt(0) / 2 }; // points moved by hand stay the same ones
  for (let turn = step; turn < n; turn += step) {
    const far = farAt(turn);
    if (far < best.far) best = { turn, far };
  }
  return b.map((_, i) => b[(i + best.turn) % n]);
}

// With a loop drawn by hand. They all run the same way round, so that they add up.
const withDrawn = (loops, loop) => [...loops, loopSize(loop) < 0 ? [...loop].reverse() : loop];

const EVEN_POINTS = 96;
function mixLoop(a, b, part) {
  if (loopSize(a) * loopSize(b) < 0) b = [...b].reverse();
  if (a.length !== b.length) [a, b] = [evenly(a, EVEN_POINTS), evenly(b, EVEN_POINTS)];
  const to = turnedToFit(a, b);
  return a.map((p, i) => ({
    x: p.x + (to[i].x - p.x) * part,
    y: p.y + (to[i].y - p.y) * part,
    round: p.round || to[i].round,
  }));
}

// The area `part` (0..1) of the way from one to another. With more loops in one than in the
// other there is no way between them, so it changes at the next keyframe.
function mixAreas(a, b, part) {
  if (a === b || part === 0) return a;
  const [from, to] = [readLoops(a), readLoops(b)];
  if (from.length !== to.length) return a;
  return writeLoops(from.map((loop, i) => mixLoop(loop, to[i], part)));
}
