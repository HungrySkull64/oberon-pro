'use strict';
// The timeline: tracks, clips, tools and drawing. Clips are kept in seconds,
// snapped to the project's frames. Dropping or moving a clip over another
// overwrites it, like Premiere's overwrite edit. Edits that change many clips
// at once live in edit.js.

const TRACKS = [
  { id: 'V2', kind: 'video' },
  { id: 'V1', kind: 'video' },
  { id: 'A1', kind: 'audio' },
  { id: 'A2', kind: 'audio' },
];
const TRACK_H = 54;
const RULER_H = 26;
const EDGE = 7; // px from a clip's edge that trims instead of moves
const SNAP_PX = 12; // how close (in px) an edge must come before it snaps
const WAVE_PER_SECOND = 100;

const TOOLS = {
  select: { key: 'v', label: 'Select', cursor: '' },
  cut: { key: 'c', label: 'Cut', cursor: 'crosshair' },
  push: { key: 'a', label: 'Push', cursor: 'e-resize' },
};

const tl = {
  clips: [], // { id, m, track, start, in, out, fx, tin, tout, disabled }
  selected: new Set(),
  playhead: 0,
  zoom: 60, // pixels per second
  snap: true,
  tool: 'select',
  markIn: null,
  markOut: null,
  markers: [],
  undo: [],
  redo: [],
  nextId: 1,
};

const newFx = () => ({ x: 0, y: 0, scale: 100, rotation: 0, opacity: 100, volume: 0 });
const frameDur = () => 1 / project.fps;
const snapFrame = (t) => Math.max(0, Math.round(t * project.fps) / project.fps);
const clipLen = (c) => c.out - c.in;
const clipEnd = (c) => c.start + clipLen(c);
const trackKind = (id) => TRACKS.find((t) => t.id === id).kind;
const tlDuration = () => tl.clips.reduce((d, c) => Math.max(d, clipEnd(c)), 0);
const mediaLength = (m) => (m.kind === 'image' ? Infinity : (m.info && m.info.duration) || 0);
const clipById = (id) => tl.clips.find((c) => c.id === id);
// The clip that ends exactly where c starts (or starts where c ends), on c's track.
const prevAdjacent = (c) => tl.clips.find((x) => x.track === c.track && x !== c && Math.abs(clipEnd(x) - c.start) < 1e-6);
const nextAdjacent = (c) => tl.clips.find((x) => x.track === c.track && x !== c && Math.abs(x.start - clipEnd(c)) < 1e-6);

// ---------- Undo ----------

function snapshot() {
  return { clips: tl.clips.map((c) => ({ ...c, fx: { ...c.fx } })), markers: [...tl.markers] };
}

function restore(s) {
  tl.clips = s.clips;
  tl.markers = s.markers;
  tl.selected = new Set([...tl.selected].filter((id) => clipById(id)));
}

function commit() {
  tl.undo.push(snapshot());
  if (tl.undo.length > 300) tl.undo.shift();
  tl.redo = [];
}

function undo() {
  if (!tl.undo.length) return;
  tl.redo.push(snapshot());
  restore(tl.undo.pop());
  timelineChanged();
}

function redo() {
  if (!tl.redo.length) return;
  tl.undo.push(snapshot());
  restore(tl.redo.pop());
  timelineChanged();
}

// ---------- Basic edits ----------

// Clears [a, b) on a track, cutting into or removing whatever is there.
function clearRange(track, a, b, keep = new Set()) {
  const out = [];
  for (const c of tl.clips) {
    if (c.track !== track || keep.has(c.id) || clipEnd(c) <= a + 1e-9 || c.start >= b - 1e-9) { out.push(c); continue; }
    if (c.start < a - 1e-9) out.push({ ...c, fx: { ...c.fx }, out: c.in + (a - c.start), tout: 0 });
    if (clipEnd(c) > b + 1e-9) {
      const cut = b - c.start;
      out.push({ ...c, fx: { ...c.fx }, id: c.start < a - 1e-9 ? tl.nextId++ : c.id, start: b, in: c.in + cut, tin: 0 });
    }
  }
  tl.clips = out;
}

function trackFor(m, wanted) {
  const kind = m.kind === 'audio' ? 'audio' : 'video';
  if (wanted && trackKind(wanted) === kind) return wanted;
  return kind === 'audio' ? 'A1' : 'V1';
}

// Puts media on the timeline (overwriting), using [inPt, outPt) of it if given.
function addClip(m, track, start, inPt, outPt, noCommit) {
  const len = m.kind === 'image' ? STILL_SECONDS : snapFrame(mediaLength(m));
  const a = inPt === undefined || inPt === null ? 0 : inPt;
  let b = outPt === undefined || outPt === null ? (m.kind === 'image' ? a + STILL_SECONDS : len) : outPt;
  if (m.kind !== 'image') b = Math.min(b, len);
  if (!(b - a > 0)) return null;
  if (!noCommit) commit();
  const c = { id: tl.nextId++, m, track: trackFor(m, track), start: snapFrame(start), in: a, out: b, fx: newFx(), tin: 0, tout: 0, disabled: false };
  clearRange(c.track, c.start, clipEnd(c));
  tl.clips.push(c);
  tl.selected = new Set([c.id]);
  timelineChanged();
  return c;
}

// Cuts clips at t: the selected ones, or every clip there if none is selected
// (or if allTracks).
function splitAt(t, allTracks) {
  t = snapFrame(t);
  const useSel = !allTracks && tl.selected.size > 0;
  const hit = tl.clips.filter((c) => c.start < t - 1e-9 && clipEnd(c) > t + 1e-9 && (!useSel || tl.selected.has(c.id)));
  if (!hit.length) return;
  commit();
  for (const c of hit) splitClip(c, t);
  timelineChanged();
}

function splitClip(c, t) {
  const right = { ...c, fx: { ...c.fx }, id: tl.nextId++, start: t, in: c.in + (t - c.start), tin: 0 };
  c.out = c.in + (t - c.start);
  c.tout = 0;
  tl.clips.push(right);
  return right;
}

function deleteSelected(ripple) {
  const gone = tl.clips.filter((c) => tl.selected.has(c.id));
  if (!gone.length) return;
  commit();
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
  // In/out range and markers.
  if (tl.markIn !== null || tl.markOut !== null) {
    const a = tl.markIn ?? 0;
    const b = tl.markOut ?? tlDuration();
    const r = document.createElement('div');
    r.className = 'tl-range';
    r.style.left = `${xOf(a)}px`;
    r.style.width = `${Math.max(1, xOf(b - a))}px`;
    rulerEl.append(r);
  }
  for (const t of tl.markers) {
    const mk = document.createElement('div');
    mk.className = 'tl-marker';
    mk.style.left = `${xOf(t)}px`;
    rulerEl.append(mk);
  }
}

function renderClips() {
  for (const lane of lanesEl.children) lane.replaceChildren();
  for (const c of tl.clips) {
    const lane = lanesEl.querySelector(`[data-track="${c.track}"]`);
    const el = document.createElement('div');
    el.className = `tl-clip ${trackKind(c.track)}${tl.selected.has(c.id) ? ' selected' : ''}${c.m.kind === 'image' ? ' still' : ''}${c.disabled ? ' disabled' : ''}`;
    el.style.left = `${xOf(c.start)}px`;
    const w = Math.max(2, xOf(clipLen(c)));
    el.style.width = `${w}px`;
    el.dataset.id = c.id;
    if (c.m.peaks) el.append(waveCanvas(c, w));
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = c.m.name;
    el.append(name);
    // Transitions: a slanted tab at each faded edge.
    if (c.tin > 0) el.append(transitionTab('in', c.tin, !!prevAdjacent(c)));
    if (c.tout > 0 && !nextAdjacent(c)) el.append(transitionTab('out', c.tout, false));
    lane.append(el);
  }
}

function transitionTab(side, dur, cross) {
  const t = document.createElement('div');
  t.className = `tl-trans ${side}${cross ? ' cross' : ''}`;
  t.style.width = `${xOf(cross ? dur / 2 : dur)}px`;
  t.title = `${cross ? 'Cross dissolve' : side === 'in' ? 'Fade in' : 'Fade out'} · ${dur.toFixed(2)} s`;
  return t;
}

// Draws a clip's sound as a waveform, scaled by its volume.
function waveCanvas(c, w) {
  const cv = document.createElement('canvas');
  cv.className = 'wave';
  const audio = trackKind(c.track) === 'audio';
  const h = TRACK_H - 10;
  const width = Math.min(Math.ceil(w), 8000);
  cv.width = width;
  cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = audio ? 'rgba(62, 230, 200, .6)' : 'rgba(232, 232, 242, .25)';
  const p = c.m.peaks;
  const gain = Math.pow(10, (c.fx.volume || 0) / 20);
  const mid = audio ? h / 2 : h - 2;
  const amp = audio ? h / 2 - 2 : h / 2.4;
  for (let x = 0; x < width; x++) {
    const t0 = c.in + (x / w) * clipLen(c);
    const t1 = c.in + ((x + 1) / w) * clipLen(c);
    let v = 0;
    for (let i = Math.floor(t0 * WAVE_PER_SECOND); i <= Math.floor(t1 * WAVE_PER_SECOND) && i < p.length; i++) v = Math.max(v, p[i] || 0);
    const y = Math.min(1, v * gain) * amp;
    if (audio) g.fillRect(x, mid - y, 1, Math.max(1, 2 * y));
    else g.fillRect(x, mid - y, 1, Math.max(1, y));
  }
  return cv;
}

function renderPlayhead() {
  playheadEl.style.left = `${xOf(tl.playhead)}px`;
}

function renderTools() {
  for (const name of Object.keys(TOOLS)) $(`tool-${name}`).classList.toggle('on', tl.tool === name);
  lanesEl.style.cursor = TOOLS[tl.tool].cursor;
}

function renderTimeline() {
  renderRuler();
  renderClips();
  renderPlayhead();
  renderTools();
  $('t-undo').disabled = !tl.undo.length;
  $('t-redo').disabled = !tl.redo.length;
}

// Called after every edit: tidy transitions, redraw, and let the viewer and
// Effect Controls catch up.
function timelineChanged() {
  for (const c of tl.clips) {
    // A crossfade can't be longer than either clip; a fade not longer than its clip.
    const p = prevAdjacent(c);
    c.tin = Math.max(0, Math.min(c.tin || 0, clipLen(c), p ? clipLen(p) : Infinity));
    c.tout = Math.max(0, Math.min(c.tout || 0, clipLen(c)));
  }
  renderTimeline();
  programEdited();
  renderEffects();
}

// ---------- Snapping ----------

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
  for (const p of pts) if (Math.abs(xOf(p) - xOf(t)) <= SNAP_PX && (best === null || Math.abs(p - t) < Math.abs(best - t))) best = p;
  return best === null ? snapFrame(t) : best;
}

// Like snapTime, but also says whether it snapped (for the snap line).
function snapHit(t, pts) {
  const s = snapTime(t, pts);
  return { t: s, hit: tl.snap && pts.some((p) => Math.abs(p - s) < 1e-9) };
}

// The bright line that shows where something snapped.
const snapLine = document.createElement('div');
snapLine.className = 'tl-snap';
function showSnap(t) {
  if (t === null || t === undefined) { snapLine.remove(); return; }
  snapLine.style.left = `${xOf(t)}px`;
  if (snapLine.parentNode !== contentEl) contentEl.append(snapLine);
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

function edgeAt(el, clientX) {
  const r = el.getBoundingClientRect();
  if (clientX - r.left < EDGE) return 'in';
  if (r.right - clientX < EDGE) return 'out';
  return null;
}

let drag = null;
const cutLine = document.createElement('div');
cutLine.className = 'tl-razor';

function setTool(name) {
  tl.tool = name;
  cutLine.remove();
  renderTools();
}

lanesEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  setMode('timeline');
  lanesEl.setPointerCapture(e.pointerId);
  const el = e.target.closest('.tl-clip');
  const t = timeAtX(e.clientX);

  if (tl.tool === 'cut') {
    if (!el) return;
    const cut = snapTime(t, snapPoints(new Set()));
    const c = clipById(+el.dataset.id);
    const pool = e.shiftKey ? tl.clips : [c];
    const hit = pool.filter((x) => x.start < cut - 1e-9 && clipEnd(x) > cut + 1e-9);
    if (!hit.length) return;
    commit();
    for (const x of hit) splitClip(x, cut);
    timelineChanged();
    return;
  }

  if (tl.tool === 'push') {
    // Selects everything from here on, on every track (Shift: just this track), then moves it.
    const lane = laneAt(e.clientY);
    tl.selected = new Set(tl.clips.filter((c) => clipEnd(c) > t && (!e.shiftKey || c.track === lane)).map((c) => c.id));
    if (!tl.selected.size) { renderTimeline(); return; }
    const first = tl.clips.filter((c) => tl.selected.has(c.id)).sort((a, b) => a.start - b.start)[0];
    startMove(first, e, false);
    renderTimeline();
    return;
  }

  if (!el) {
    if (!e.shiftKey && !e.ctrlKey) tl.selected.clear();
    programSeek(snapFrame(t));
    renderTimeline();
    renderEffects();
    drag = { kind: 'playhead' };
    return;
  }
  const c = clipById(+el.dataset.id);
  if (e.shiftKey || e.ctrlKey) {
    if (tl.selected.has(c.id)) tl.selected.delete(c.id); else tl.selected.add(c.id);
  } else if (!tl.selected.has(c.id)) tl.selected = new Set([c.id]);
  const edge = edgeAt(el, e.clientX);
  if (edge) {
    drag = {
      kind: edge === 'in' ? 'trim-in' : 'trim-out',
      ripple: false,
      clip: c,
      x0: e.clientX,
      t0: t,
      before: snapshot(),
      orig: new Map([[c.id, { ...c }]]),
      later: tl.clips.filter((x) => x.track === c.track && x !== c && x.start >= clipEnd(c) - 1e-6).map((x) => [x, x.start]),
      pts: snapPoints(new Set([c.id])),
      moved: false,
    };
  } else {
    startMove(c, e, e.altKey);
  }
  renderTimeline();
  renderEffects();
});

function startMove(c, e, duplicate) {
  const moving = tl.clips.filter((x) => tl.selected.has(x.id));
  drag = {
    kind: 'move',
    duplicate,
    clip: c,
    x0: e.clientX,
    y0: e.clientY,
    t0: timeAtX(e.clientX),
    before: snapshot(),
    orig: new Map(moving.map((x) => [x.id, { ...x }])),
    pts: snapPoints(new Set(moving.map((x) => x.id))),
    moved: false,
  };
}

lanesEl.addEventListener('pointermove', (e) => {
  if (!drag) {
    hoverCursor(e);
    return;
  }
  if (drag.kind === 'playhead') {
    const h = snapHit(timeAtX(e.clientX), snapPoints(new Set(), true));
    showSnap(h.hit ? h.t : null);
    programSeek(snapFrame(h.t));
    return;
  }
  if (!drag.moved && Math.abs(e.clientX - drag.x0) < 3 && (drag.kind !== 'move' || Math.abs(e.clientY - drag.y0) < 6)) return;
  if (!drag.moved && drag.duplicate) {
    // Alt+drag: leave copies behind, move the originals.
    for (const id of drag.orig.keys()) { const o = clipById(id); tl.clips.push({ ...o, fx: { ...o.fx }, id: tl.nextId++ }); }
  }
  drag.moved = true;
  const dt = timeAtX(e.clientX) - drag.t0;
  const o = drag.orig.get(drag.clip.id);
  const c = drag.clip;
  if (drag.kind === 'move') {
    // Snap whichever edge of the grabbed clip lands nearest a snap point.
    let start = Math.max(0, o.start + dt);
    const a = snapHit(start, drag.pts);
    const b = snapHit(start + clipLen(o), drag.pts);
    let line = null;
    if (a.hit && (!b.hit || Math.abs(a.t - start) <= Math.abs(b.t - clipLen(o) - start))) { start = a.t; line = a.t; }
    else if (b.hit) { start = snapFrame(b.t - clipLen(o)); line = b.t; }
    else start = snapFrame(start);
    showSnap(line);
    const shift = start - o.start;
    const lane = laneAt(e.clientY);
    const laneShift = lane && trackKind(lane) === trackKind(o.track) ? TRACKS.findIndex((t) => t.id === lane) - TRACKS.findIndex((t) => t.id === o.track) : 0;
    for (const [id, orig] of drag.orig) {
      const x = clipById(id);
      x.start = snapFrame(Math.max(0, orig.start + shift));
      const ti = TRACKS.findIndex((t) => t.id === orig.track) + laneShift;
      x.track = TRACKS[ti] && TRACKS[ti].kind === trackKind(orig.track) ? TRACKS[ti].id : orig.track;
    }
  } else if (drag.kind === 'trim-in') {
    const h = snapHit(o.start + dt, drag.pts);
    showSnap(h.hit ? h.t : null);
    let start = h.t;
    if (c.m.kind !== 'image') start = Math.max(start, o.start - o.in); // can't go before the media's first frame
    start = Math.max(0, Math.min(start, clipEnd(o) - frameDur()));
    if (drag.ripple) {
      // Ripple: the clip keeps its place and everything after it slides.
      const d = start - o.start;
      c.in = o.in + d;
      c.start = o.start;
      for (const [x, s0] of drag.later) x.start = snapFrame(s0 - d);
    } else {
      c.start = start;
      c.in = o.in + (start - o.start);
    }
  } else {
    const h = snapHit(clipEnd(o) + dt, drag.pts);
    showSnap(h.hit ? h.t : null);
    let end = h.t;
    end = Math.min(end, o.start + (mediaLength(o.m) - o.in));
    end = Math.max(end, o.start + frameDur());
    c.out = o.in + (end - o.start);
    if (drag.ripple) for (const [x, s0] of drag.later) x.start = snapFrame(s0 + (end - clipEnd(o)));
  }
  renderClips();
});

function hoverCursor(e) {
  if (tl.tool === 'cut') {
    const el = e.target.closest('.tl-clip');
    if (!el) { cutLine.remove(); return; }
    const t = snapTime(timeAtX(e.clientX), snapPoints(new Set(), true));
    cutLine.style.left = `${xOf(t)}px`;
    contentEl.append(cutLine);
    return;
  }
  if (tl.tool !== 'select') return;
  const el = e.target.closest('.tl-clip');
  if (!el) { lanesEl.style.cursor = ''; return; }
  const edge = edgeAt(el, e.clientX);
  lanesEl.style.cursor = edge ? 'ew-resize' : 'grab';
}
lanesEl.addEventListener('pointerleave', () => cutLine.remove());

function endDrag() {
  if (!drag) return;
  const d = drag;
  drag = null;
  showSnap(null);
  if (d.kind === 'playhead' || !d.moved) { renderTimeline(); return; }
  // Keep the edit, overwriting whatever the moved clips now cover.
  tl.undo.push(d.before);
  tl.redo = [];
  if (!d.ripple) {
    const keep = new Set(d.orig.keys());
    for (const id of d.orig.keys()) {
      const c = clipById(id);
      clearRange(c.track, c.start, clipEnd(c), keep);
    }
  }
  timelineChanged();
}
lanesEl.addEventListener('pointerup', endDrag);
lanesEl.addEventListener('pointercancel', endDrag);

// The ruler moves the playhead.
rulerEl.addEventListener('pointerdown', (e) => {
  setMode('timeline');
  rulerEl.setPointerCapture(e.pointerId);
  rulerSeek(e);
});
rulerEl.addEventListener('pointermove', (e) => { if (rulerEl.hasPointerCapture(e.pointerId)) rulerSeek(e); });
rulerEl.addEventListener('pointerup', () => showSnap(null));
function rulerSeek(e) {
  const h = snapHit(timeAtX(e.clientX), snapPoints(new Set(), true));
  showSnap(h.hit ? h.t : null);
  programSeek(snapFrame(h.t));
}

// Wheel: scroll sideways; Ctrl+wheel (or Alt+wheel, as in Premiere) zooms around the pointer.
scrollEl.addEventListener('wheel', (e) => {
  if (e.ctrlKey || e.altKey) {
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

// A drop target can't read the dragged data until the drop itself, so note
// which media item is being dragged as soon as the drag starts.
let binDrag = null;
document.addEventListener('dragstart', (e) => {
  const idx = e.dataTransfer && e.dataTransfer.getData('application/x-wavecut-media');
  binDrag = idx ? +idx : null;
});
const ghost = document.createElement('div');
ghost.className = 'tl-ghost';

// Where media m would land for a pointer at (clientX, clientY): its left edge
// sits under the pointer, and either edge snaps.
function dropTarget(m, clientX, clientY) {
  const track = trackFor(m, laneAt(clientY));
  const marks = sourceMarksFor(m);
  const a = marks.in ?? 0;
  const len = (marks.out ?? (m.kind === 'image' ? a + STILL_SECONDS : mediaLength(m))) - a;
  const pts = snapPoints(new Set());
  let start = Math.max(0, timeAtX(clientX));
  const s1 = snapHit(start, pts);
  const s2 = snapHit(start + len, pts);
  let line = null;
  if (s1.hit && (!s2.hit || Math.abs(s1.t - start) <= Math.abs(s2.t - len - start))) { start = s1.t; line = s1.t; }
  else if (s2.hit && s2.t - len >= 0) { start = s2.t - len; line = s2.t; }
  else if (tl.snap) {
    // Just past the end of the track's last clip: butt it up against it.
    const end = tl.clips.filter((c) => c.track === track).reduce((d, c) => Math.max(d, clipEnd(c)), 0);
    if (start > end && xOf(start - end) < 48) { start = end; line = end; }
  }
  return { track, start: snapFrame(start), len, line, marks };
}

function showGhost(m, e) {
  const d = dropTarget(m, e.clientX, e.clientY);
  const lane = lanesEl.querySelector(`[data-track="${d.track}"]`);
  ghost.className = `tl-ghost ${trackKind(d.track)}${e.ctrlKey ? ' insert' : ''}`;
  ghost.textContent = e.ctrlKey ? `Insert ${m.name}` : m.name;
  ghost.style.left = `${xOf(d.start)}px`;
  ghost.style.width = `${Math.max(4, xOf(d.len))}px`;
  ghost.style.top = `${lanesEl.offsetTop + lane.offsetTop + 4}px`;
  ghost.style.height = `${TRACK_H - 8}px`;
  if (ghost.parentNode !== contentEl) contentEl.append(ghost);
  showSnap(d.line);
  for (const l of lanesEl.children) l.classList.toggle('drop', l.dataset.track === d.track);
}

function hideGhost() {
  ghost.remove();
  showSnap(null);
  for (const l of lanesEl.children) l.classList.remove('drop');
}

lanesEl.addEventListener('dragover', (e) => {
  if (!e.dataTransfer.types.includes('application/x-wavecut-media')) return;
  e.preventDefault();
  e.stopPropagation();
  e.dataTransfer.dropEffect = 'copy';
  const m = binDrag !== null ? media[binDrag] : null;
  if (m && m.info) showGhost(m, e);
});
lanesEl.addEventListener('dragleave', (e) => { if (!lanesEl.contains(e.relatedTarget)) hideGhost(); });
document.addEventListener('dragend', () => { binDrag = null; hideGhost(); });
lanesEl.addEventListener('drop', (e) => {
  const idx = e.dataTransfer.getData('application/x-wavecut-media');
  if (idx === '') return;
  e.preventDefault();
  e.stopPropagation();
  hideGhost();
  binDrag = null;
  const m = media[+idx];
  if (m && m.info) dropMedia(m, e.clientX, e.clientY, e.ctrlKey);
});

// Overwrites what's under it; with Ctrl held, inserts instead (everything
// from that point on moves right to make room).
function dropMedia(m, clientX, clientY, insert) {
  setMode('timeline');
  const d = dropTarget(m, clientX, clientY);
  commit();
  if (insert) openGap(d.start, snapFrame(d.len));
  addClip(m, d.track, d.start, d.marks.in, d.marks.out, true);
  setStatusHint(insert ? `Inserted ${m.name}: everything after it moved right` : `Placed ${m.name}`);
}

// Adds a clip to the end of its track (double-click in the bin).
function appendToTimeline(m) {
  if (!m || !m.info) return;
  const track = trackFor(m);
  const end = tl.clips.filter((c) => c.track === track).reduce((d, c) => Math.max(d, clipEnd(c)), 0);
  setMode('timeline');
  const marks = sourceMarksFor(m);
  addClip(m, track, end, marks.in, marks.out);
  programSeek(end);
  followPlayhead();
}

// ---------- Buttons ----------

for (const name of Object.keys(TOOLS)) $(`tool-${name}`).addEventListener('click', () => setTool(name));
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
