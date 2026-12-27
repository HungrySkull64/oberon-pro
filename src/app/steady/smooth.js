'use strict';
// The Steady effect's sums: the way the camera should have gone, and how to move each picture
// to get there. No page elements here (test/steady.test.js).
//
// A fix is { x, y, turn, grow }, in the units of motion.js: a picture is turned and enlarged
// around its middle, then shifted. That uncovers its edges, so all of a shot is enlarged by
// the same amount until they are out of sight. Where that would take more than allowed, the
// camera is followed more closely instead.

const NO_FIX = { x: 0, y: 0, turn: 0, grow: 0 };
const STEADIEST = 2.5; // seconds that the camera's way is evened out over, at full strength
const CLOSER = 7; // ways to follow it: each evens out over half the time of the one before
const BELL_REACH = 3; // how many of those times to each side count

// The value at place `at` of a list, evened out by how much each place near it counts
// (`bell`, from the middle outwards). A straight line is put through what is near, so that the ends of a pan don't lag behind.
function evenedAt(list, bell, at) {
  const reach = bell.length - 1;
  let [s0, s1, s2, t0, t1] = [0, 0, 0, 0, 0];
  const end = Math.min(list.length - 1, at + reach);
  for (let i = Math.max(0, at - reach); i <= end; i++) {
    const d = i - at;
    const w = bell[d < 0 ? -d : d];
    s0 += w;
    s1 += w * d;
    s2 += w * d * d;
    t0 += w * list[i];
    t1 += w * d * list[i];
  }
  const det = s0 * s2 - s1 * s1;
  return det > 1e-9 ? (s2 * t0 - s1 * t1) / det : list[at];
}

// All of a list, evened out over `wide` places to each side as a bell curve. What comes out is so smooth that a few places tell the rest.
const PLACES = 8; // worked out in every `wide`
function evenedOut(list, wide) {
  if (wide < 0.3) return Float64Array.from(list);
  const bell = Float64Array.from({ length: Math.ceil(BELL_REACH * wide) + 1 }, (_, i) =>
    Math.exp(-0.5 * (i / wide) ** 2),
  );
  const step = Math.max(1, Math.floor(wide / PLACES));
  if (step === 1) return Float64Array.from(list, (_, i) => evenedAt(list, bell, i));
  const last = list.length - 1;
  const known = Array.from({ length: Math.floor(last / step) + 1 }, (_, k) => evenedAt(list, bell, k * step));
  return Float64Array.from(list, (_, i) => {
    const k = Math.floor(i / step);
    // Near the ends there is no place beyond to go by.
    if (k < 1 || k + 2 >= known.length) return evenedAt(list, bell, i);
    const [a, b, c, d] = known.slice(k - 1, k + 3);
    const x = i / step - k;
    return b + (x / 2) * (c - a + x * (2 * a - 5 * b + 4 * c - d + x * (3 * (b - c) + d - a)));
  });
}

const averageOf = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;

// How large a picture `wide` times as wide as high must be for a fix to leave no edge in sight.
function zoomToCover({ x, y, turn, grow }, wide) {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const small = Math.exp(-grow);
  const off = [Math.abs(cos * x + sin * y) * small, Math.abs(cos * y - sin * x) * small];
  const seen = [(Math.abs(cos) * wide + Math.abs(sin)) * small, (Math.abs(sin) * wide + Math.abs(cos)) * small];
  const [across, down] = [(wide - 2 * off[0]) / seen[0], (1 - 2 * off[1]) / seen[1]];
  const share = Math.min(across, down);
  return share > 0 ? Math.max(1, 1 / share) : Infinity;
}

function fixBetween(a, b, share) {
  const mix = (key) => a[key] + (b[key] - a[key]) * share;
  return { x: mix('x'), y: mix('y'), turn: mix('turn'), grow: mix('grow') };
}

// Fixes for each frame of a path, for every way to follow it: the calmest first, and at last
// exactly as it was filmed. Each is worked out when it is first asked for.
function calmerWays(path, wide, still) {
  const smoothed = (i) =>
    path.map((list) => {
      if (still && i === 0) return new Float64Array(list.length).fill(averageOf(list));
      return evenedOut(list, wide / 2 ** i);
    });
  const ways = Array.from({ length: CLOSER }, (_, i) => {
    let smooth = null;
    return (f) => {
      smooth ||= smoothed(i);
      const off = (k) => smooth[k][f] - path[k][f];
      return { x: off(0), y: off(1), turn: off(2), grow: off(3) };
    };
  });
  return [...ways, () => NO_FIX];
}

// The least of what is near each place, and then evened out: never above the list itself.
function gentlyBelow(list, reach) {
  const near = (from, f) => from.slice(Math.max(0, f - reach), f + reach + 1);
  const least = Array.from(list, (_, f) => Math.min(...near(list, f)));
  return least.map((_, f) => averageOf(near(least, f)));
}

// The fixes of one shot and how much it is enlarged: { fixes, zoom }.
function steadyShot(path, { wide, still, shape, most, gentle }) {
  const count = path[0].length;
  const ways = calmerWays(path, wide, still);
  const needs = Array.from({ length: count }, (_, f) => zoomToCover(ways[0](f), shape));
  const zoom = Math.min(
    1 + most,
    needs.reduce((a, b) => Math.max(a, b), 1),
  );
  // How calm each frame can be: ways.length - 1 for the calmest, 0 for as it was filmed.
  const last = ways.length - 1;
  const calm = needs.map((need, f) => {
    if (need <= zoom) return last;
    let level = 0;
    while (level < last && zoomToCover(ways[last - level - 1](f), shape) <= zoom) level++;
    return level;
  });
  const levels = calm.every((v) => v === last) ? calm : gentlyBelow(calm, gentle);
  const fixes = levels.map((level, f) => {
    const low = Math.min(last - 1, Math.floor(level));
    const fix = fixBetween(ways[last - low](f), ways[last - low - 1](f), level - low);
    // Between two that fit there is nearly always room; if not, less of it.
    for (let share = 1; share > 0; share -= 0.1) {
      const less = fixBetween(NO_FIX, fix, share);
      if (zoomToCover(less, shape) <= zoom + 1e-9) return less;
    }
    return NO_FIX;
  });
  return { fixes, zoom };
}

// All fixes of a motion for the effect's values `p`: { fixes, zooms }, by frame.
function steadyAll(motion, { strength, most, how }) {
  const fps = motion.rate[0] / motion.rate[1];
  const about = {
    wide: STEADIEST * (strength / 100) ** 2 * fps,
    still: how === 'still',
    shape: motion.shape[0] / motion.shape[1],
    most: most / 100,
    gentle: Math.ceil(fps / 2),
  };
  const shots = motionShots(motion).map((shot) => steadyShot(motionPath(motion, shot), about));
  return { fixes: shots.flatMap((s) => s.fixes), zooms: shots.flatMap((s) => s.fixes.map(() => s.zoom)) };
}

const STEADY_KEPT = 24; // settings remembered for each motion, as keyframes go back and forth
const steadyKept = new WeakMap(); // motion -> settings -> what steadyAll gave, or null for a damaged one
function steadyOf(p) {
  const { motion } = p;
  if (!motion || typeof motion !== 'object') return null;
  if (!steadyKept.has(motion)) steadyKept.set(motion, isMotion(motion) ? new Map() : null);
  const kept = steadyKept.get(motion);
  if (!kept) return null;
  const how = { strength: p.how === 'still' ? 100 : Math.round(p.strength), most: Math.round(p.most), how: p.how };
  const key = `${how.strength} ${how.most} ${how.how}`;
  if (!kept.has(key)) {
    if (kept.size >= STEADY_KEPT) kept.delete(kept.keys().next().value);
    kept.set(key, steadyAll(motion, how));
  }
  return kept.get(key);
}

// How the picture at media time t is moved: { x, y, turn, zoom, shape }, `zoom` with what
// hides the edges. null: not at all.
function steadyAt(p, t) {
  const all = steadyOf(p);
  if (!all) return null;
  const { rate, first, shape } = p.motion;
  const frame = Math.floor((t * rate[0]) / rate[1] + 1e-6) - first;
  const f = Math.max(0, Math.min(all.fixes.length - 1, frame));
  const { x, y, turn, grow } = all.fixes[f];
  const zoom = all.zooms[f];
  return { x: x * zoom, y: y * zoom, turn, zoom: zoom * Math.exp(grow), shape: shape[0] / shape[1] };
}

// Where a place on the picture, 0 to 1 each way, is once it is steadied.
function steadiedPlace(at, [x, y]) {
  if (!at) return [x, y];
  const [px, py] = [(x - 0.5) * at.shape, y - 0.5];
  const [cos, sin] = [Math.cos(at.turn) * at.zoom, Math.sin(at.turn) * at.zoom];
  return [0.5 + (cos * px - sin * py + at.x) / at.shape, 0.5 + sin * px + cos * py + at.y];
}

// The most that the effect enlarges a picture, 1 for not at all.
function steadyZoom(e) {
  const all = steadyOf(e.params);
  return all ? all.zooms.reduce((a, b) => Math.max(a, b), 1) : 1;
}
