'use strict';
// A reel: the outline of a subject in every frame of a stretch of a video, packed small
// enough to live in a project file. No page elements here (test/reel.test.js);
// reel-shelf.js keeps the ones in use.
//
// An outline is OUTLINE_SIDE x OUTLINE_SIDE numbers over the whole picture, 0 to 15:
// low is outside the subject, high is inside, and in between is its edge.
//
// A reel is { id, first, count, rate: [num, den], shape: [w, h], picked, parts }. Its frames
// are numbered as the video's are; `picked` are those where the subject was picked by hand.
// parts[k] holds frames k * REEL_PART and on as text, packed by the engine
// (engine/core/src/outlines/). A reel is never changed: new outlines make a new one, so
// Undo can go back.

const OUTLINE_SIDE = 256;
const REEL_PART = 32; // frames
const OUTLINE_LEVELS = OUTLINE_SIDE ** 2;

const isReel = (r) =>
  !!r &&
  typeof r.id === 'string' &&
  Number.isInteger(r.first) &&
  Number.isInteger(r.count) &&
  r.count > 0 &&
  r.count <= Object.keys(r.parts || {}).length * REEL_PART &&
  [r.rate, r.shape].every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every((v) => v > 0)) &&
  Array.isArray(r.picked) &&
  !!r.parts &&
  typeof r.parts === 'object' &&
  Object.values(r.parts).every((text) => typeof text === 'string');

const reelEnd = (reel) => reel.first + reel.count;
const reelPartOf = (frame) => Math.floor(frame / REEL_PART);

// The frame of the reel to show at media time t. Beyond its ends it holds the nearest.
function reelFrame(reel, t) {
  const frame = Math.floor((t * reel.rate[0]) / reel.rate[1] + 1e-6);
  return Math.max(reel.first, Math.min(reelEnd(reel) - 1, frame));
}

// The outlines of part k by frame number. A damaged part has none.
function readPart(reel, k) {
  const found = new Map();
  const levels = reel.parts[k] ? ob.outlines.read(reel.parts[k]) : null;
  if (!levels) return found;
  for (let i = 0; i < REEL_PART; i++) {
    const frame = k * REEL_PART + i;
    if (frame >= reel.first && frame < reelEnd(reel))
      found.set(frame, levels.slice(i * OUTLINE_LEVELS, (i + 1) * OUTLINE_LEVELS));
  }
  return found;
}

// Part k with `outlines` (by frame number) put in place of what `reel` had there, if any.
function writePart(reel, k, outlines) {
  const start = k * REEL_PART;
  const places = [];
  for (let i = 0; i < REEL_PART; i++) if (outlines.has(start + i)) places.push(i);
  const levels = new Uint8Array(places.length * OUTLINE_LEVELS);
  places.forEach((i, n) => levels.set(outlines.get(start + i), n * OUTLINE_LEVELS));
  const within = (frame) => Math.max(0, Math.min(REEL_PART, frame - start));
  const old = { part: reel?.parts[k], from: reel ? within(reel.first) : 0, to: reel ? within(reelEnd(reel)) : 0 };
  return ob.outlines.write(old, places, levels);
}

// A reel with `outlines` (by frame number, without gaps) put in place of what `reel` had
// there. `reel` is null, or an earlier one of the same video that they overlap or join.
function reelWith(reel, outlines, { id, rate, shape, picked }) {
  const frames = [...outlines.keys()].sort((a, b) => a - b);
  const [from, to] = [frames[0], frames[frames.length - 1] + 1];
  const first = reel ? Math.min(reel.first, from) : from;
  const end = reel ? Math.max(reelEnd(reel), to) : to;
  const parts = { ...reel?.parts };
  for (let k = reelPartOf(from); k <= reelPartOf(to - 1); k++) parts[k] = writePart(reel, k, outlines);
  return { id, first, count: end - first, rate, shape, picked, parts };
}

// Where the subject is in each frame of the reel (path.js).
function reelPath(reel) {
  const parts = [];
  for (let k = reelPartOf(reel.first); k <= reelPartOf(reelEnd(reel) - 1); k++) parts.push(reel.parts[k]);
  return pathFrom(ob.outlines.path(parts, reel.first - reelPartOf(reel.first) * REEL_PART, reel.count));
}
