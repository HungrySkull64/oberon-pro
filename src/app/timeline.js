'use strict';
// The timeline: tracks, clips and editing (drop, move, trim, split, delete,
// ripple delete, snapping, zoom, undo). Clips are kept in seconds, snapped to
// the project's frames. Dropping or moving a clip over another overwrites it,
// like Premiere's overwrite edit.

const TRACKS = [
  { id: 'V2', kind: 'video' },
  { id: 'V1', kind: 'video' },
  { id: 'A1', kind: 'audio' },
  { id: 'A2', kind: 'audio' },
];
const TRACK_H = 54;
const RULER_H = 26;
const EDGE = 7; // px from a clip's edge that trims instead of moves
const SNAP_PX = 9;

const tl = {
  clips: [], // { id, m, track, start, in, out }
  selected: new Set(),
  playhead: 0,
  zoom: 60, // pixels per second
  snap: true,
  undo: [],
  redo: [],
  nextId: 1,
};

const frameDur = () => 1 / project.fps;
const snapFrame = (t) => Math.max(0, Math.round(t * project.fps) / project.fps);
const clipLen = (c) => c.out - c.in;
const clipEnd = (c) => c.start + clipLen(c);
const trackKind = (id) => TRACKS.find((t) => t.id === id).kind;
const tlDuration = () => tl.clips.reduce((d, c) => Math.max(d, clipEnd(c)), 0);
const mediaLength = (m) => (m.kind === 'image' ? Infinity : (m.info && m.info.duration) || 0);

// ---------- Undo ----------

function snapshot() { return tl.clips.map((c) => ({ ...c })); }

function commit(label) {
  tl.undo.push(snapshot());
  if (tl.undo.length > 300) tl.undo.shift();
  tl.redo = [];
  return label;
}

function undo() {
  if (!tl.undo.length) return;
  tl.redo.push(snapshot());
  tl.clips = tl.undo.pop();
  tl.selected.clear();
  timelineChanged();
}

function redo() {
  if (!tl.redo.length) return;
  tl.undo.push(snapshot());
  tl.clips = tl.redo.pop();
  tl.selected.clear();
  timelineChanged();
}

// ---------- Edits ----------

// Clears [a, b) on a track, cutting into or removing whatever is there.
function clearRange(track, a, b, keep = new Set()) {
  const out = [];
  for (const c of tl.clips) {
    if (c.track !== track || keep.has(c.id) || clipEnd(c) <= a + 1e-9 || c.start >= b - 1e-9) { out.push(c); continue; }
    if (c.start < a - 1e-9) out.push({ ...c, out: c.in + (a - c.start) });
    if (clipEnd(c) > b + 1e-9) {
      const cut = b - c.start;
      out.push({ ...c, id: c.start < a - 1e-9 ? tl.nextId++ : c.id, start: b, in: c.in + cut });
    }
  }
  tl.clips = out;
}

function trackFor(m, wanted) {
  const kind = m.kind === 'audio' ? 'audio' : 'video';
  if (wanted && trackKind(wanted) === kind) return wanted;
  return kind === 'audio' ? 'A1' : 'V1';
}

function addClip(m, track, start) {
  commit('add');
  const len = m.kind === 'image' ? STILL_SECONDS : snapFrame(mediaLength(m));
  if (!(len > 0)) return null;
  const c = { id: tl.nextId++, m, track: trackFor(m, track), start: snapFrame(start), in: 0, out: len };
  clearRange(c.track, c.start, clipEnd(c));
  tl.clips.push(c);
  tl.selected = new Set([c.id]);
  timelineChanged();
  return c;
}

function splitAt(t, onlySelected) {
  t = snapFrame(t);
  const hit = tl.clips.filter((c) => c.start < t - 1e-9 && clipEnd(c) > t + 1e-9 && (!onlySelected || tl.selected.has(c.id)));
  if (!hit.length) return;
  commit('split');
  for (const c of hit) {
    const right = { ...c, id: tl.nextId++, start: t, in: c.in + (t - c.start) };
    c.out = c.in + (t - c.start);
    tl.clips.push(right);
  }
  timelineChanged();
}

function deleteSelected(ripple) {
  const gone = tl.clips.filter((c) => tl.selected.has(c.id));
  if (!gone.length) return;
  commit(ripple ? 'ripple delete' : 'delete');
  tl.clips = tl.clips.filter((c) => !tl.selected.has(c.id));
  if (ripple) {
    // Close each gap on its own track, last first so earlier shifts stay right.
    for (const g of gone.sort((a, b) => b.start - a.start)) {
      const len = clipLen(g);
      for (const c of tl.clips) if (c.track === g.track && c.start >= clipEnd(g) - 1e-9) c.start = snapFrame(c.start - len);
    }
  }
  tl.selected.clear();
  timelineChanged();
}

// ---------- Drawing ----------

const lanesEl = $('tl-lanes');
const scrollEl = $('tl-scroll');
const contentEl = $('tl-content');
const rulerEl = $('tl-ruler');
const playheadEl = $('tl-playhead');

const xOf = (t) => t * tl.zoom;
const tOf = (x) => Math.max(0, x / tl.zoom);

function buildTracks() {
  const heads = $('tl-heads');
  for (const t of TRACKS) {
    const h = document.createElement('div');
    h.className = `tl-head ${t.kind}`;
    h.textContent = t.id;
    heads.append(h);
    const lane = document.createElement('div');
    lane.className = `tl-lane ${t.kind}`;
    lane.dataset.track = t.id;
    lanesEl.append(lane);
  }
}

function renderRuler() {
  rulerEl.replaceChildren();
  const width = Math.max(scrollEl.clientWidth, xOf(tlDuration() + 30));
  contentEl.style.width = `${width}px`;
  // A label roughly every 90 px, at a round number of seconds (or frames).
  const steps = [1 / project.fps, 5 / project.fps, 10 / project.fps, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const step = steps.find((s) => s * tl.zoom >= 90) || 600;
  const first = Math.floor(tOf(scrollEl.scrollLeft) / step) * step;
  const last = tOf(scrollEl.scrollLeft + scrollEl.clientWidth) + step;
  for (let t = first; t <= last; t += step) {
    const tick = document.createElement('span');
    tick.style.left = `${xOf(t)}px`;
    tick.textContent = step < 1 ? timecode(t, project.fps).slice(3) : timecode(t, project.fps).slice(3, 8);
    rulerEl.append(tick);
  }
}

function renderClips() {
  for (const lane of lanesEl.children) lane.replaceChildren();
  for (const c of tl.clips) {
    const lane = lanesEl.querySelector(`[data-track="${c.track}"]`);
    const el = document.createElement('div');
    el.className = `tl-clip ${trackKind(c.track)}${tl.selected.has(c.id) ? ' selected' : ''}${c.m.kind === 'image' ? ' still' : ''}`;
    el.style.left = `${xOf(c.start)}px`;
    el.style.width = `${Math.max(2, xOf(clipLen(c)))}px`;
    el.dataset.id = c.id;
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = c.m.name + (c.m.kind === 'video' && c.m.info && c.m.info.audio ? '  ♪' : '');
    el.append(name);
    lane.append(el);
  }
}

function renderPlayhead() {
  playheadEl.style.left = `${xOf(tl.playhead)}px`;
}

function renderTimeline() {
  renderRuler();
  renderClips();
  renderPlayhead();
  $('t-undo').disabled = !tl.undo.length;
  $('t-redo').disabled = !tl.redo.length;
}

// Called after every edit: redraw, and let the program viewer catch up.
function timelineChanged() {
  renderTimeline();
  programEdited();
}

// ---------- Snapping ----------

function snapPoints(skipIds) {
  const pts = [0, tl.playhead];
  for (const c of tl.clips) if (!skipIds.has(c.id)) pts.push(c.start, clipEnd(c));
  return pts;
}

// Moves t onto the nearest snap point within reach, if snapping is on.
function snapTime(t, pts) {
  if (!tl.snap) return snapFrame(t);
  let best = null;
  for (const p of pts) if (Math.abs(xOf(p) - xOf(t)) <= SNAP_PX && (best === null || Math.abs(p - t) < Math.abs(best - t))) best = p;
  return snapFrame(best === null ? t : best);
}

// ---------- Mouse ----------

function laneAt(clientY) {
  for (const lane of lanesEl.children) {
    const r = lane.getBoundingClientRect();
    if (clientY >= r.top && clientY < r.bottom) return lane.dataset.track;
  }
  return null;
}

function timeAtX(clientX) {
  return tOf(clientX - contentEl.getBoundingClientRect().left);
}

let drag = null;

lanesEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  setMode('timeline');
  const el = e.target.closest('.tl-clip');
  if (!el) {
    if (!e.shiftKey && !e.ctrlKey) tl.selected.clear();
    programSeek(snapFrame(timeAtX(e.clientX)));
    renderTimeline();
    drag = { kind: 'playhead' };
    lanesEl.setPointerCapture(e.pointerId);
    return;
  }
  const c = tl.clips.find((x) => x.id === +el.dataset.id);
  if (e.shiftKey || e.ctrlKey) {
    if (tl.selected.has(c.id)) tl.selected.delete(c.id); else tl.selected.add(c.id);
  } else if (!tl.selected.has(c.id)) tl.selected = new Set([c.id]);
  const r = el.getBoundingClientRect();
  const kind = e.clientX - r.left < EDGE ? 'trim-in' : r.right - e.clientX < EDGE ? 'trim-out' : 'move';
  const moving = kind === 'move' ? tl.clips.filter((x) => tl.selected.has(x.id)) : [c];
  drag = {
    kind,
    clip: c,
    x0: e.clientX,
    t0: timeAtX(e.clientX),
    before: snapshot(),
    orig: new Map(moving.map((x) => [x.id, { ...x }])),
    pts: snapPoints(new Set(moving.map((x) => x.id))),
    moved: false,
  };
  lanesEl.setPointerCapture(e.pointerId);
  renderTimeline();
});

lanesEl.addEventListener('pointermove', (e) => {
  if (!drag) {
    const el = e.target.closest('.tl-clip');
    if (!el) { lanesEl.style.cursor = ''; return; }
    const r = el.getBoundingClientRect();
    lanesEl.style.cursor = e.clientX - r.left < EDGE || r.right - e.clientX < EDGE ? 'ew-resize' : 'grab';
    return;
  }
  if (drag.kind === 'playhead') { programSeek(snapFrame(timeAtX(e.clientX))); return; }
  if (!drag.moved && Math.abs(e.clientX - drag.x0) < 3 && drag.kind === 'move' && laneAt(e.clientY) === drag.clip.track) return;
  drag.moved = true;
  const dt = timeAtX(e.clientX) - drag.t0;
  const o = drag.orig.get(drag.clip.id);
  const c = drag.clip;
  if (drag.kind === 'move') {
    // Snap whichever edge of the grabbed clip lands nearest a snap point.
    let start = Math.max(0, o.start + dt);
    const sStart = snapTime(start, drag.pts);
    const sEnd = snapTime(start + clipLen(o), drag.pts) - clipLen(o);
    start = Math.abs(sStart - start) <= Math.abs(sEnd - start) ? sStart : snapFrame(sEnd);
    const shift = start - o.start;
    const lane = laneAt(e.clientY);
    const laneShift = lane && trackKind(lane) === trackKind(o.track) ? TRACKS.findIndex((t) => t.id === lane) - TRACKS.findIndex((t) => t.id === o.track) : 0;
    for (const [id, orig] of drag.orig) {
      const x = tl.clips.find((k) => k.id === id);
      x.start = snapFrame(Math.max(0, orig.start + shift));
      const ti = TRACKS.findIndex((t) => t.id === orig.track) + laneShift;
      x.track = TRACKS[ti] && TRACKS[ti].kind === trackKind(orig.track) ? TRACKS[ti].id : orig.track;
    }
  } else if (drag.kind === 'trim-in') {
    let start = snapTime(o.start + dt, drag.pts);
    start = Math.max(start, o.start - o.in); // can't go before the media's first frame
    start = Math.min(start, clipEnd(o) - frameDur());
    c.start = start;
    c.in = o.in + (start - o.start);
  } else {
    let end = snapTime(clipEnd(o) + dt, drag.pts);
    end = Math.min(end, o.start + (mediaLength(o.m) - o.in));
    end = Math.max(end, o.start + frameDur());
    c.out = o.in + (end - o.start);
  }
  renderClips();
});

function endDrag(e) {
  if (!drag) return;
  const d = drag;
  drag = null;
  if (d.kind === 'playhead' || !d.moved) { renderTimeline(); return; }
  // Keep the edit, overwriting whatever the moved clips now cover.
  tl.undo.push(d.before);
  tl.redo = [];
  const keep = new Set(d.orig.keys());
  for (const id of d.orig.keys()) {
    const c = tl.clips.find((k) => k.id === id);
    clearRange(c.track, c.start, clipEnd(c), keep);
  }
  timelineChanged();
}
lanesEl.addEventListener('pointerup', endDrag);
lanesEl.addEventListener('pointercancel', endDrag);

// The ruler moves the playhead.
rulerEl.addEventListener('pointerdown', (e) => {
  setMode('timeline');
  rulerEl.setPointerCapture(e.pointerId);
  programSeek(snapFrame(timeAtX(e.clientX)));
});
rulerEl.addEventListener('pointermove', (e) => { if (rulerEl.hasPointerCapture(e.pointerId)) programSeek(snapFrame(timeAtX(e.clientX))); });

// Wheel: scroll sideways; Ctrl+wheel zooms around the pointer.
scrollEl.addEventListener('wheel', (e) => {
  if (e.ctrlKey) {
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 1.25 : 0.8, e.clientX);
  } else if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
    e.preventDefault();
    scrollEl.scrollLeft += e.deltaY;
  }
}, { passive: false });
scrollEl.addEventListener('scroll', renderRuler);
window.addEventListener('resize', renderRuler);

function zoomBy(f, clientX) {
  const r = scrollEl.getBoundingClientRect();
  const x = clientX === undefined ? xOf(tl.playhead) - scrollEl.scrollLeft : clientX - r.left;
  const t = tOf(scrollEl.scrollLeft + x);
  tl.zoom = Math.max(2, Math.min(project.fps * 40, tl.zoom * f));
  renderTimeline();
  scrollEl.scrollLeft = xOf(t) - x;
}

function zoomFit() {
  const d = tlDuration();
  if (!d) return;
  tl.zoom = Math.max(2, (scrollEl.clientWidth - 40) / d);
  scrollEl.scrollLeft = 0;
  renderTimeline();
}

// Keeps the playhead in view while playing.
function followPlayhead() {
  const x = xOf(tl.playhead);
  if (x < scrollEl.scrollLeft || x > scrollEl.scrollLeft + scrollEl.clientWidth - 40) scrollEl.scrollLeft = Math.max(0, x - 60);
}

// ---------- Dropping media from the bin ----------

lanesEl.addEventListener('dragover', (e) => {
  if (!e.dataTransfer.types.includes('application/x-wavecut-media')) return;
  e.preventDefault();
  e.stopPropagation();
  e.dataTransfer.dropEffect = 'copy';
  for (const lane of lanesEl.children) lane.classList.toggle('drop', lane.dataset.track === laneAt(e.clientY));
});
lanesEl.addEventListener('dragleave', () => { for (const lane of lanesEl.children) lane.classList.remove('drop'); });
lanesEl.addEventListener('drop', (e) => {
  const idx = e.dataTransfer.getData('application/x-wavecut-media');
  if (idx === '') return;
  e.preventDefault();
  e.stopPropagation();
  for (const lane of lanesEl.children) lane.classList.remove('drop');
  const m = media[+idx];
  if (!m || !m.info) return;
  setMode('timeline');
  const start = snapTime(timeAtX(e.clientX), snapPoints(new Set()));
  addClip(m, laneAt(e.clientY), start);
});

// Adds a clip to the end of its track (the E key, or double-click in the bin).
function appendToTimeline(m) {
  if (!m || !m.info) return;
  const track = trackFor(m);
  const end = tl.clips.filter((c) => c.track === track).reduce((d, c) => Math.max(d, clipEnd(c)), 0);
  setMode('timeline');
  addClip(m, track, end);
  programSeek(end);
  followPlayhead();
}

// ---------- Buttons ----------

$('t-split').addEventListener('click', () => splitAt(tl.playhead, tl.selected.size > 0));
$('t-delete').addEventListener('click', (e) => deleteSelected(e.shiftKey));
$('t-undo').addEventListener('click', undo);
$('t-redo').addEventListener('click', redo);
$('t-snap').addEventListener('click', () => toggleSnap());
$('t-zoom-in').addEventListener('click', () => zoomBy(1.5));
$('t-zoom-out').addEventListener('click', () => zoomBy(1 / 1.5));
$('t-fit').addEventListener('click', zoomFit);

function toggleSnap() {
  tl.snap = !tl.snap;
  $('t-snap').classList.toggle('on', tl.snap);
}


document.documentElement.style.setProperty('--track-h', `${TRACK_H}px`);
document.documentElement.style.setProperty('--ruler-h', `${RULER_H}px`);
