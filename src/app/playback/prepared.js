'use strict';
// Playing the parts of the edit that were made ready (prepare.js) in place of drawing them.
const partsOpen = new Map(); // key -> { player, from, canvas, since }: playing, or about to
const PART_LATE = 1000; // ms without a first picture: something is wrong with the file

// The key of the part to play at time t, or null if it has to be drawn. What is laid over
// the picture just to look at is never in a part.
function readyPart(t) {
  if (!prepared.ready.size || tryOn.id !== null || compare.on || pickedShown()) return null;
  const n = partAt(t);
  if (n >= partCount()) return null;
  const key = keyOfPart(n);
  return prepared.ready.has(key) ? key : null;
}

// Where time t is in a part's video: a hair later, or rounding gives the frame before.
const inPart = (t, from) => t - from + 1e-6;

function openReadyPart(key, t) {
  if (partsOpen.has(key)) return partsOpen.get(key);
  const { n, file } = prepared.ready.get(key);
  const { w, h } = prog.playSize;
  const { from } = partSpan(n);
  const player = ob.createPlayer({
    ...{ path: file, width: w, height: h, ...rateParts(project.rate) },
    ...{ hasVideo: true, hasAudio: false, still: false, fine: false, deep: false, fullRange: false },
  });
  player.start(Math.max(0, inPart(t, from)));
  const part = { player, from, canvas: sized(w, h), since: performance.now() };
  partsOpen.set(key, part);
  return part;
}

// Puts the ready picture for time t in the viewer. Until the first is there, the one before stays.
function showPart(key, t) {
  const part = openReadyPart(key, t);
  const at = inPart(t, part.from);
  if (part.player.drawFrameAt(at, part.canvas)) part.canvas.hasFrame = true;
  if (part.canvas.hasFrame) {
    keepUp(part, at, pace.speed);
    composite([{ canvas: part.canvas, alpha: 1 }]);
  } else if (performance.now() - part.since > PART_LATE) {
    closePart(key);
    forgetPart(key);
  }
}

function closePart(key) {
  partsOpen.get(key)?.player.stop();
  partsOpen.delete(key);
}

// Stops all but these.
function closeParts(keep = []) {
  for (const key of partsOpen.keys()) if (!keep.includes(key)) closePart(key);
}
