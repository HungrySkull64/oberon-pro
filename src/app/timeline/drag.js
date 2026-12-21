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

// Empty space: lets go of the selection and brings the playhead here.
function pressEmptySpace(e) {
  if (!e.shiftKey && !e.ctrlKey) tl.selected.clear();
  programSeek(snapFrame(timeAtX(e.clientX)));
  renderTimeline();
  renderEffects();
  drag = { kind: 'playhead' };
}

function grabClip(el, e) {
  const c = clipById(+el.dataset.id);
  selectClip(c, e.shiftKey || e.ctrlKey);
  const edge = edgeAt(el, e.clientX);
  if (edge) startDrag(edge === 'in' ? 'trim-in' : 'trim-out', c, [c], e);
  else startMove(c, e, e.altKey);
  renderTimeline();
  renderEffects();
}

// Selects a clip; with `toggle` it is added to the selection or taken out.
function selectClip(c, toggle) {
  if (!tl.selected.has(c.id)) tl.selected = new Set(toggle ? [...tl.selected, c.id] : [c.id]);
  else if (toggle) tl.selected.delete(c.id);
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
  if (drag.kind === 'playhead') {
    seekToMouse(e);
    return;
  }
  if (!drag.moved && !movedEnough(e)) return;
  if (!drag.moved && drag.duplicate) leaveCopiesBehind();
  drag.moved = true;
  DRAGS[drag.kind](drag.orig.get(drag.clip.id), timeAtX(e.clientX) - drag.t0, e);
  renderClips();
});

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
  const down = tracksDown(o.track, laneAt(e.clientY));
  for (const [id, orig] of drag.orig) {
    const c = clipById(id);
    c.start = snapFrame(Math.max(0, orig.start + (start - o.start)));
    c.track = trackBelow(orig.track, down);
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
  const earliest = o.m.kind === 'image' ? 0 : o.start - o.in; // the media's first frame
  const start = Math.max(0, Math.min(Math.max(h.t, earliest), clipEnd(o) - frameDur()));
  drag.clip.start = start;
  drag.clip.in = o.in + (start - o.start);
}

function dragEndEdge(o, dt) {
  const h = snapHit(clipEnd(o) + dt, drag.pts);
  showSnap(h.hit ? h.t : null);
  const latest = o.start + (mediaLength(o.m) - o.in); // the media's last frame
  const end = Math.max(Math.min(h.t, latest), o.start + frameDur());
  drag.clip.out = o.in + (end - o.start);
}

// ---------- Letting go ----------

function endDrag() {
  if (!drag) return;
  const d = drag;
  drag = null;
  showSnap(null);
  if (d.kind === 'playhead' || !d.moved) {
    renderTimeline();
    return;
  }
  tl.undo.push(d.before);
  tl.redo = [];
  // The dragged clips overwrite whatever they now cover.
  const keep = new Set(d.orig.keys());
  for (const c of [...keep].map(clipById)) clearRange(c.track, c.start, clipEnd(c), keep);
  timelineChanged();
}
lanesEl.addEventListener('pointerup', endDrag);
lanesEl.addEventListener('pointercancel', endDrag);
