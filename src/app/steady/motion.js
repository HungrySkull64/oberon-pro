'use strict';
// How the camera moved through a stretch of a video, as the engine found it (motion.rs), for
// the Steady effect. No page elements here (test/steady.test.js).
//
// A motion is { of, rate: [frames, seconds], shape: [w, h], first, steps, cuts }. `of` says
// whose it is. `steps` has four whole numbers for each frame from `first` on: how far the
// picture moved right and down since the frame before (in picture heights), turned and grew,
// all times MOTION_FINE. `cuts` are the frames where another shot starts. A motion is never
// changed: a new look makes a new one.

const MOTION_FINE = 1e5;
const MOTION_PARTS = 4;
const TOLD_PARTS = 5; // the engine adds whether there is a cut

const isMotion = (m) =>
  !!m &&
  [m.rate, m.shape, m.steps, m.cuts].every(Array.isArray) &&
  [m.rate, m.shape].every((pair) => pair.length === 2 && pair.every((v) => v > 0)) &&
  Number.isInteger(m.first) &&
  m.steps.length > 0 &&
  m.steps.length % MOTION_PARTS === 0 &&
  m.steps.every(Number.isFinite) &&
  m.cuts.every(Number.isInteger);

const motionFrames = (m) => m.steps.length / MOTION_PARTS;
const motionEnd = (m) => m.first + motionFrames(m);

// Whose motion it is. A file that was moved is still the same one.
const motionOwner = (m) => `${m.name} ${m.info.duration}`;
const isMotionOf = (motion, m) => motion.of === motionOwner(m);

// A motion of the numbers the engine told, one list after another.
function motionFrom(told, about) {
  const [steps, cuts] = [[], []];
  for (const list of told)
    for (let i = 0; i < list.length; i += TOLD_PARTS) {
      if (list[i + MOTION_PARTS]) cuts.push(about.first + steps.length / MOTION_PARTS);
      for (let k = 0; k < MOTION_PARTS; k++) steps.push(Math.round(list[i + k] * MOTION_FINE));
    }
  return { ...about, steps, cuts };
}

// The shots, as [from, to) counted from the motion's first frame.
function motionShots(m) {
  const count = motionFrames(m);
  const cuts = m.cuts.map((f) => f - m.first).filter((i) => i > 0 && i < count);
  const edges = [0, ...cuts, count];
  return edges.slice(1).map((to, i) => [edges[i], to]);
}

// Where the picture has got to in each frame of a shot: four lists, one for each part.
function motionPath(m, [from, to]) {
  return Array.from({ length: MOTION_PARTS }, (_, k) => {
    const path = new Float64Array(to - from);
    for (let i = 1; i < path.length; i++) path[i] = path[i - 1] + m.steps[(from + i) * MOTION_PARTS + k] / MOTION_FINE;
    return path;
  });
}

// The frames to look at for a clip that shows [first, end): a little more, so it can be made
// longer, and the camera's way is known beyond its ends.
const MOTION_SPARE = 2; // seconds
function framesToSteady([first, end], fps, length) {
  const spare = Math.round(MOTION_SPARE * fps);
  return [Math.max(0, first - spare), Math.min(Math.max(end, Math.ceil(length * fps - 1e-3)), end + spare)];
}
