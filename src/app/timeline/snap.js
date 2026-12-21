'use strict';
// Snapping: edges, markers, marks and the playhead pull at whatever is dragged,
// and a bright line shows where it caught.
const SNAP_PX = 12; // how close (in px) an edge must come before it snaps

function snapPoints(skipIds, noPlayhead) {
  const pts = [0, ...tl.markers];
  if (!noPlayhead) pts.push(tl.playhead);
  if (tl.markIn !== null) pts.push(tl.markIn);
  if (tl.markOut !== null) pts.push(tl.markOut);
  for (const c of tl.clips) if (!skipIds.has(c.id)) pts.push(c.start, clipEnd(c));
  return pts;
}

// Moves t onto the nearest snap point within reach, if snapping is on.
function snapTime(t, pts) {
  if (!tl.snap) return snapFrame(t);
  let best = null;
  for (const p of pts)
    if (Math.abs(xOf(p) - xOf(t)) <= SNAP_PX && (best === null || Math.abs(p - t) < Math.abs(best - t))) best = p;
  return best === null ? snapFrame(t) : best;
}

// Like snapTime, but also says whether it snapped (for the snap line).
function snapHit(t, pts) {
  const s = snapTime(t, pts);
  return { t: s, hit: tl.snap && pts.some((p) => Math.abs(p - s) < 1e-9) };
}

// Snaps whichever end of [start, start + len) is nearest a snap point: the new
// start and where the line goes, or null if neither end is in reach.
function snapSpan(start, len, pts) {
  const head = snapHit(start, pts);
  const tail = snapHit(start + len, pts);
  if (head.hit && (!tail.hit || Math.abs(head.t - start) <= Math.abs(tail.t - len - start))) {
    return { start: head.t, line: head.t };
  }
  return tail.hit ? { start: snapFrame(tail.t - len), line: tail.t } : null;
}

// The bright line that shows where something snapped.
const snapLine = document.createElement('div');

snapLine.className = 'tl-snap';

function showSnap(t) {
  if (t === null || t === undefined) {
    snapLine.remove();
    return;
  }
  snapLine.style.left = `${xOf(t)}px`;
  if (snapLine.parentNode !== contentEl) contentEl.append(snapLine);
}

function toggleSnap() {
  tl.snap = !tl.snap;
  $('t-snap').classList.toggle('on', tl.snap);
}
