'use strict';
// The mouse on the tracks: selecting clips, moving them, trimming their edges
// and dragging the playhead. A drag changes the clips as it goes; letting go
// makes it one undo step.

// The drag going on, or null:
//   kind     one of DRAGS below
//   clip     the clip grabbed          before   the timeline as it was, for undo
//   x0, y0   where the mouse went down t0       the time under it
//   orig     clip id -> how each dragged clip was
//   pts      where it can snap         moved    false until the mouse really moves
let drag = null;

const EDGE = 7; // px from a clip's edge that trims instead of moves

// ---------- Pressing ----------

lanesEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  setMode('timeline');
  lanesEl.setPointerCapture(e.pointerId);
  const el = e.target.closest('.tl-clip');
  if (tl.tool === 'cut') cutAt(e);
  else if (tl.tool === 'push') pushFrom(e);
  else if (el) grabClip(el, e);
  else pressEmptySpace(e);
});

// Empty space: dragging draws a box that picks clips (box-select.js); a plain
// click lets go of the selection and brings the playhead here.
function pressEmptySpace(e) {
  const adding = e.shiftKey || e.ctrlKey;
  drag = { ...startBox(e, adding), adding, clientX: e.clientX, clientY: e.clientY, moved: false };
}

function clickEmptySpace(d) {
  if (!d.adding) tl.selected.clear();
  programSeek(snapFrame(timeAtX(d.clientX)));
  selectionChanged();
}

function grabClip(el, e) {
  const c = clipById(+el.dataset.id);
  if (trackLocked(c.track)) {
    pressEmptySpace(e);
    return;
  }
  selectClip(c, e.shiftKey || e.ctrlKey, e.altKey);
  const edge = edgeAt(el, e.clientX);
  if (edge) startDrag(edge === 'in' ? 'trim-in' : 'trim-out', c, trimmedWith(c, edge, e.altKey), e);
  else startMove(c, e, e.altKey);
  selectionChanged();
}

// Selects a clip and its linked half (`alone`: just this one); with `toggle`
// they are added to the selection or taken out.
function selectClip(c, toggle, alone) {
  const ids = (alone ? [c] : withLinked([c])).map((x) => x.id);
  if (alone && !toggle) tl.selected = new Set(ids);
  else if (!tl.selected.has(c.id)) tl.selected = new Set(toggle ? [...tl.selected, ...ids] : ids);
  else if (toggle) for (const id of ids) tl.selected.delete(id);
}

// A trimmed clip, plus its linked half if that half's edge is in the same place.
function trimmedWith(c, edge, alone) {
  const p = alone ? null : withLinked([c]).find((x) => x !== c);
  const at = (x) => (edge === 'in' ? x.start : clipEnd(x));
  return p && Math.abs(at(p) - at(c)) < 1e-6 ? [c, p] : [c];
}

function startMove(c, e, duplicate) {
  startDrag('move', c, selectedClips(), e);
  drag.duplicate = duplicate;
}

function startDrag(kind, clip, dragged, e) {
  drag = {
    kind,
    clip,
    x0: e.clientX,
    y0: e.clientY,
    t0: timeAtX(e.clientX),
    before: snapshot(),
    orig: new Map(dragged.map((c) => [c.id, { ...c }])),
    pts: snapPoints(new Set(dragged.map((c) => c.id))),
    moved: false,
  };
}

// ---------- Dragging ----------

const DRAGS = { move: dragClips, 'trim-in': dragStartEdge, 'trim-out': dragEndEdge };

lanesEl.addEventListener('pointermove', (e) => {
  if (!drag) {
    hoverCursor(e);
    return;
  }
  if (drag.kind === 'box') {
    drag.moved = drag.moved || Math.hypot(e.clientX - drag.clientX, e.clientY - drag.clientY) >= 4;
    if (drag.moved) dragBox(drag, e);
    return;
  }
  if (!drag.moved && !movedEnough(e)) return;
  if (!drag.moved && drag.duplicate) leaveCopiesBehind();
  if (!drag.moved && drag.kind === 'move') requestAnimationFrame(() => tracksAlong(drag));
  Object.assign(drag, { moved: true, at: { clientX: e.clientX, clientY: e.clientY } });
  DRAGS[drag.kind](drag.orig.get(drag.clip.id), timeAtX(e.clientX) - drag.t0, e);
  renderClips();
});

// While a clip is dragged to the top or bottom edge, the tracks scroll along under it.
function tracksAlong(d) {
  if (!d || drag !== d) return;
  requestAnimationFrame(() => tracksAlong(d));
  const o = d.orig.get(d.clip.id);
  if (!scrollTracks(trackKind(o.track), d.at.clientY, d.y0)) return;
  dragClips(o, timeAtX(d.at.clientX) - d.t0, d.at);
  renderClips();
}

// A few pixels of wobble while clicking isn't a drag.
function movedEnough(e) {
  return Math.abs(e.clientX - drag.x0) >= 3 || (drag.kind === 'move' && Math.abs(e.clientY - drag.y0) >= 6);
}

// Alt+drag: leave copies where the clips were, and move the originals.
function leaveCopiesBehind() {
  for (const id of drag.orig.keys()) tl.clips.push({ ...clipById(id), id: tl.nextId++ });
}

// The three below get `o`, the grabbed clip as it was, and `dt`, how far the
// mouse has gone in seconds.

function dragClips(o, dt, e) {
  const free = Math.max(0, o.start + dt);
  const { start, line } = snapSpan(free, clipLen(o), drag.pts) || { start: snapFrame(free), line: null };
  showSnap(line);
  const kind = trackKind(o.track);
  const down = tracksDown(o.track, trackUnder(e.clientY, [kind]));
  const going = [...drag.orig.values()].map((c) => c.track).filter((id) => trackKind(id) === kind);
  if (down) makeRoomBelow(going, down);
  for (const [id, orig] of drag.orig) {
    const c = clipById(id);
    c.start = snapFrame(Math.max(0, orig.start + (start - o.start)));
    // Only clips of the grabbed kind change track: a picture moved up to V2
    // leaves its sound on A1.
    const to = trackKind(orig.track) === kind ? trackBelow(orig.track, down) : orig.track;
    c.track = trackLocked(to) ? orig.track : to;
  }
}

const trackIndex = (id) => TRACKS.findIndex((t) => t.id === id);
// How many tracks down it is from one to another; 0 if clips can't go there.
function tracksDown(from, to) {
  return to && trackKind(to) === trackKind(from) ? trackIndex(to) - trackIndex(from) : 0;
}
// The track `down` tracks below, or the same one if there is none of its kind.
function trackBelow(track, down) {
  const t = TRACKS[trackIndex(track) + down];
  return t && t.kind === trackKind(track) ? t.id : track;
}

function dragStartEdge(o, dt) {
  const h = snapHit(o.start + dt, drag.pts);
  showSnap(h.hit ? h.t : null);
  const mediaStart = (c) => (isStill(c.m) ? 0 : timeOfMedia(c, c.back ? mediaLength(c.m) : 0));
  const earliest = mediaStart(o); // the first frame there is
  const start = Math.max(0, Math.min(Math.max(h.t, earliest), clipEnd(o) - frameDur()));
  for (const [id, was] of drag.orig) {
    const s = Math.max(mediaStart(was), Math.min(start, clipEnd(was) - frameDur()));
    Object.assign(clipById(id), trimmedTo(was, s));
  }
}

function dragEndEdge(o, dt) {
  const h = snapHit(clipEnd(o) + dt, drag.pts);
  showSnap(h.hit ? h.t : null);
  const mediaEnd = (c) => timeOfMedia(c, c.back ? 0 : mediaLength(c.m));
  const latest = mediaEnd(o); // the last frame there is
  const end = Math.max(Math.min(h.t, latest), o.start + frameDur());
  for (const [id, was] of drag.orig) {
    const e = Math.max(Math.min(end, mediaEnd(was)), was.start + frameDur());
    Object.assign(clipById(id), trimmedTo(was, undefined, e));
  }
}

// ---------- Letting go ----------

function endDrag() {
  if (!drag) return;
  const d = drag;
  drag = null;
  showSnap(null);
  if (d.kind === 'box') {
    if (d.moved) endBox();
    else clickEmptySpace(d);
    return;
  }
  if (!d.moved) {
    renderTimeline();
    clickedClip(d.clip, performance.now());
    return;
  }
  commit(d.before);
  // The dragged clips overwrite whatever they now cover.
  const keep = new Set(d.orig.keys());
  for (const c of [...keep].map(clipById)) clearRange(c.track, c.start, clipEnd(c), keep);
  settleTracks();
  timelineChanged();
}
lanesEl.addEventListener('pointerup', endDrag);
lanesEl.addEventListener('pointercancel', endDrag);
