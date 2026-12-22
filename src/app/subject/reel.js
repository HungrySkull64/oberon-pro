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
// parts[k] holds frames k * REEL_PART and on, each as what changed since the one before,
// squeezed and in base64. A reel is never changed: new outlines make a new one, so Undo
// can go back.

const OUTLINE_SIDE = 256;
const OUTLINE_MOST = 15;
const REEL_PART = 32; // frames
const OUTLINE_BYTES = OUTLINE_SIDE ** 2 / 2; // two numbers to a byte

const isReel = (r) =>
  !!r &&
  typeof r.id === 'string' &&
  Number.isInteger(r.first) &&
  Number.isInteger(r.count) &&
  r.count > 0 &&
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

function packOutline(outline, into, at) {
  for (let i = 0; i < OUTLINE_BYTES; i++) into[at + i] = (outline[2 * i] << 4) | outline[2 * i + 1];
}

function unpackOutline(from, at) {
  const outline = new Uint8Array(2 * OUTLINE_BYTES);
  for (let i = 0; i < OUTLINE_BYTES; i++) {
    outline[2 * i] = from[at + i] >> 4;
    outline[2 * i + 1] = from[at + i] & 15;
  }
  return outline;
}

// The outlines of part k by frame number, given unsqueeze(text) -> bytes.
function readPart(reel, k, unsqueeze) {
  const found = new Map();
  if (!reel.parts[k]) return found;
  const bytes = unsqueeze(reel.parts[k]);
  if (bytes.length !== REEL_PART * OUTLINE_BYTES) return found; // damaged
  for (let i = 0; i < REEL_PART; i++) {
    const at = i * OUTLINE_BYTES;
    if (i) for (let j = at; j < at + OUTLINE_BYTES; j++) bytes[j] ^= bytes[j - OUTLINE_BYTES];
    const frame = k * REEL_PART + i;
    if (frame >= reel.first && frame < reelEnd(reel)) found.set(frame, unpackOutline(bytes, at));
  }
  return found;
}

// `outlines` is by frame number; squeeze(bytes) -> text.
function writePart(outlines, k, squeeze) {
  const plain = new Uint8Array(REEL_PART * OUTLINE_BYTES);
  for (let i = 0; i < REEL_PART; i++) {
    const outline = outlines.get(k * REEL_PART + i);
    if (outline) packOutline(outline, plain, i * OUTLINE_BYTES);
    // Frames a reel doesn't have repeat the one before, which takes no room.
    else if (i) plain.copyWithin(i * OUTLINE_BYTES, (i - 1) * OUTLINE_BYTES, i * OUTLINE_BYTES);
  }
  const changes = plain.slice();
  for (let j = OUTLINE_BYTES; j < plain.length; j++) changes[j] ^= plain[j - OUTLINE_BYTES];
  return squeeze(changes);
}

// A reel with `outlines` (by frame number, without gaps) put in place of what `reel` had
// there. `reel` is null, or an earlier one of the same video that they overlap or join.
// `how` is { id, squeeze, unsqueeze }.
function reelWith(reel, outlines, { rate, shape, picked }, how) {
  const frames = [...outlines.keys()].sort((a, b) => a - b);
  const [from, to] = [frames[0], frames[frames.length - 1] + 1];
  const first = reel ? Math.min(reel.first, from) : from;
  const end = reel ? Math.max(reelEnd(reel), to) : to;
  const parts = { ...reel?.parts };
  for (let k = reelPartOf(from); k <= reelPartOf(to - 1); k++) {
    const all = reel ? readPart(reel, k, how.unsqueeze) : new Map();
    for (let f = k * REEL_PART; f < (k + 1) * REEL_PART; f++) if (outlines.has(f)) all.set(f, outlines.get(f));
    parts[k] = writePart(all, k, how.squeeze);
  }
  return { id: how.id, first, count: end - first, rate, shape, picked, parts };
}
