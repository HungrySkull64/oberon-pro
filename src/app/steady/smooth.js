'use strict';
// How the Steady effect moves each picture. No page elements here (test/steady.test.js).
//
// The engine works out the way the camera should have gone (engine/core/src/steady.rs). It
// tells five numbers for each frame: how far the picture goes right and down, turns and
// grows, in the units of motion.js, and how much it is enlarged to hide its edges.
const MOVE_PARTS = 5;

// All moves of a motion for the effect's settings `wish`, with the `most` it is enlarged.
// `steps`: the motion's, as a typed array.
function steadyAll(motion, steps, wish) {
  const count = motionFrames(motion);
  const cuts = motion.cuts.map((f) => f - motion.first).filter((f) => f > 0 && f < count);
  const [fps, shape] = [motion.rate[0] / motion.rate[1], motion.shape[0] / motion.shape[1]];
  const moves = ob.steadyMotion({ steps, cuts, fps, shape }, wish);
  let most = 1;
  for (let i = MOVE_PARTS - 1; i < moves.length; i += MOVE_PARTS) most = Math.max(most, moves[i]);
  return { moves, most };
}

const STEADY_KEPT = 24; // settings remembered for each motion, as keyframes go back and forth
const steadyKept = new WeakMap(); // motion -> { steps, made: settings -> what steadyAll gave }, or null for a damaged one
function steadyOf(p) {
  const { motion } = p;
  if (!motion || typeof motion !== 'object') return null;
  if (!steadyKept.has(motion))
    steadyKept.set(motion, isMotion(motion) ? { steps: Float64Array.from(motion.steps), made: new Map() } : null);
  const kept = steadyKept.get(motion);
  if (!kept) return null;
  const { steps, made } = kept;
  const still = p.how === 'still';
  const wish = { strength: still ? 100 : Math.round(p.strength), most: Math.round(p.most), still };
  const key = `${wish.strength} ${wish.most} ${still}`;
  if (!made.has(key)) {
    if (made.size >= STEADY_KEPT) made.delete(made.keys().next().value);
    made.set(key, steadyAll(motion, steps, wish));
  }
  return made.get(key);
}

// How the picture at media time t is moved: { x, y, turn, zoom, shape }, `zoom` with what
// hides the edges. Between two frames it is on its way to the next, unless that is another
// shot. null: not at all.
function steadyAt(p, t) {
  const all = steadyOf(p);
  if (!all) return null;
  const { rate, first, shape } = p.motion;
  const last = motionFrames(p.motion) - 1;
  const place = Math.max(0, Math.min(last, (t * rate[0]) / rate[1] - first));
  const f = Math.floor(place + 1e-6);
  const holds = f === last || place - f < 1e-3 || p.motion.cuts.includes(first + f + 1);
  const of = (frame, k) => all.moves[frame * MOVE_PARTS + k];
  const between = (_, k) => of(f, k) + (holds ? 0 : (of(f + 1, k) - of(f, k)) * (place - f));
  const [x, y, turn, grow, zoom] = Array.from({ length: MOVE_PARTS }, between);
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
const steadyZoom = (e) => steadyOf(e.params)?.most ?? 1;
