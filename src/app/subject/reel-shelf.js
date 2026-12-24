'use strict';
// The reels (reel.js) in use, by id: clips only name theirs. They stay for Undo until
// another project is opened, and a project file carries the ones its clips use.

const reelShelf = new Map(); // id -> reel
const PARTS_READY = 6; // unpacked parts kept: enough for a few clips on screen at once
const partsReady = new Map(); // "id part" -> outlines by frame, the latest used last

const reelTools = {
  squeeze: (bytes) => ob.squeeze(bytes),
  unsqueeze: (text) => ob.unsqueeze(text, REEL_PART * OUTLINE_BYTES),
};

function shelveReel(reel) {
  reelShelf.set(reel.id, reel);
}

function clearReels() {
  reelShelf.clear();
  partsReady.clear();
}

function reelPart(reel, k) {
  const key = `${reel.id} ${k}`;
  const part = partsReady.get(key) || readPart(reel, k, reelTools.unsqueeze);
  partsReady.delete(key);
  partsReady.set(key, part);
  if (partsReady.size > PARTS_READY) partsReady.delete(partsReady.keys().next().value);
  return part;
}

const reelPaths = new WeakMap(); // reel -> its path (path.js), as working it out takes a moment

// Where the subject of a reel is in each of its frames.
function subjectPath(reel) {
  if (!reelPaths.has(reel)) {
    const places = [];
    for (let k = reelPartOf(reel.first); k <= reelPartOf(reelEnd(reel) - 1); k++) {
      const part = readPart(reel, k, reelTools.unsqueeze);
      const [from, to] = [Math.max(reel.first, k * REEL_PART), Math.min(reelEnd(reel), (k + 1) * REEL_PART)];
      for (let f = from; f < to; f++) places.push(part.has(f) ? placeOf(part.get(f)) : null);
    }
    reelPaths.set(reel, filledPath(places));
  }
  return reelPaths.get(reel);
}

// The outline for a shader (see `table` in fx/catalog.js) at media time t, or a
// stand-in that keeps the whole picture when there is no reel.
const NO_OUTLINE = { id: 'no outline', size: [1, 1, 1], bytes: true, data: () => new Uint8Array(1) };
// The little boat in the library's sample scene (fx/thumbs.js).
const SAMPLE_OUTLINE = {
  id: 'sample outline',
  size: [OUTLINE_SIDE, OUTLINE_SIDE, 1],
  bytes: true,
  values: { uShape: 16 / 9 },
  data: () =>
    Uint8Array.from({ length: OUTLINE_SIDE ** 2 }, (_, i) => {
      const [x, y] = [(i % OUTLINE_SIDE) / OUTLINE_SIDE, Math.floor(i / OUTLINE_SIDE) / OUTLINE_SIDE];
      const sail = x > 0.265 && y < 0.71 && y > 0.43 + (x - 0.265) * 2;
      return sail || (x > 0.23 && x < 0.42 && y >= 0.7 && y < 0.765) ? 255 : 0;
    }),
};
// `id` names it: the same outline always has the same one.
const tableOf = (id, outline, [width, height]) => ({
  id,
  size: [OUTLINE_SIDE, OUTLINE_SIDE, 1],
  bytes: true,
  data: () => outline.map((v) => v * 17),
  values: { uShape: width / height },
});
function outlineTable(id, t) {
  if (id === 'sample') return SAMPLE_OUTLINE;
  const reel = reelShelf.get(id);
  const frame = reel && reelFrame(reel, t);
  const outline = reel && reelPart(reel, reelPartOf(frame)).get(frame);
  if (!outline) return { ...NO_OUTLINE, values: { uShape: 0 } };
  return tableOf(`${id} ${frame}`, outline, reel.shape);
}
