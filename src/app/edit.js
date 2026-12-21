'use strict';
// Premiere-style edits that touch the whole timeline: insert and overwrite
// from the Source viewer, lift and extract, ripple trims to the playhead,
// transitions, copy and paste, markers, and jumping between edit points.

const DEFAULT_TRANSITION = 1; // seconds, Premiere's default

function setStatusHint(text) {
  const h = $('hint');
  h.textContent = text;
  h.classList.remove('flash');
  void h.offsetWidth; // restart the animation
  h.classList.add('flash');
}

// Every clip edge on the timeline, sorted.
function editPoints() {
  const pts = new Set([0]);
  for (const c of tl.clips) { pts.add(+c.start.toFixed(6)); pts.add(+clipEnd(c).toFixed(6)); }
  return [...pts].sort((a, b) => a - b);
}

// Up / Down arrows: previous / next edit point.
function goToEdit(dir) {
  const t = tl.playhead;
  const pts = editPoints();
  const p = dir < 0 ? pts.filter((x) => x < t - 1e-6).pop() : pts.find((x) => x > t + 1e-6);
  if (p !== undefined) { setMode('timeline'); programSeek(p); followPlayhead(); }
}

// Opens a gap of `len` at t on every track (sync lock), cutting clips that cross t.
function openGap(t, len) {
  for (const c of [...tl.clips]) if (c.start < t - 1e-9 && clipEnd(c) > t + 1e-9) splitClip(c, t);
  for (const c of tl.clips) if (c.start >= t - 1e-9) c.start = snapFrame(c.start + len);
}

// Removes [a, b) from every track; with close, everything after slides left.
function removeRange(a, b, close) {
  for (const tr of TRACKS) clearRange(tr.id, a, b);
  if (close) for (const c of tl.clips) if (c.start >= b - 1e-9) c.start = snapFrame(c.start - (b - a));
}

// , (insert) and . (overwrite): put the Source clip's In-Out at the playhead.
function sourceToTimeline(insert) {
  const m = src.m;
  if (!m || !m.info) { setStatusHint('Open a clip in the Source viewer first (click it in the media bin)'); return; }
  const mk = sourceMarksFor(m);
  const a = mk.in ?? 0;
  const b = mk.out ?? (m.kind === 'image' ? a + STILL_SECONDS : mediaLength(m));
  if (!(b > a)) return;
  const t = snapFrame(tl.playhead);
  const len = snapFrame(b - a);
  const track = trackFor(m);
  const after = tl.clips.filter((c) => clipEnd(c) > t + 1e-9);
  const covered = tl.clips.filter((c) => c.track === track && c.start < t + len - 1e-9 && clipEnd(c) > t + 1e-9);
  commit();
  if (insert) openGap(t, len);
  addClip(m, null, t, a, b, true);
  const secs = `${len.toFixed(1)} s`;
  if (insert) setStatusHint(after.length ? `Insert: added ${secs} at the playhead and pushed ${after.length} clip${after.length > 1 ? 's' : ''} to the right` : `Insert: added ${secs} at the playhead (nothing after it to push)`);
  else setStatusHint(covered.length ? `Overwrite: laid ${secs} over what was there; nothing moved` : `Overwrite: added ${secs} at the playhead (nothing underneath to replace)`);
  setMode('timeline');
  programSeek(t + (b - a));
  followPlayhead();
}

// ; (lift) and ' (extract): take out the timeline's In-Out range.
function liftExtract(extract) {
  if (tl.markIn === null && tl.markOut === null) { setStatusHint('Mark an In (I) and Out (O) on the timeline first'); return; }
  const a = tl.markIn ?? 0;
  const b = tl.markOut ?? tlDuration();
  if (!(b > a)) return;
  commit();
  removeRange(a, b, extract);
  tl.markIn = null;
  tl.markOut = null;
  timelineChanged();
  programSeek(a);
}

// Q / W: ripple trim the previous / next edit to the playhead.
function rippleTrimToPlayhead(dir) {
  const t = snapFrame(tl.playhead);
  const pts = editPoints();
  const a = dir < 0 ? pts.filter((x) => x < t - 1e-6).pop() : t;
  const b = dir < 0 ? t : pts.find((x) => x > t + 1e-6);
  if (a === undefined || b === undefined || !(b > a)) return;
  commit();
  removeRange(a, b, true);
  timelineChanged();
  programSeek(a);
}

// X: mark the clip under the playhead (top track first) as In-Out.
function markClip() {
  const t = tl.playhead;
  const c = TRACKS.map((tr) => tl.clips.find((x) => x.track === tr.id && x.start <= t + 1e-9 && clipEnd(x) > t + 1e-9)).find(Boolean);
  if (!c) return;
  tl.markIn = c.start;
  tl.markOut = clipEnd(c);
  renderRuler();
  refreshTransport();
}

// Ctrl+D (video), Ctrl+Shift+D (audio), Shift+D (both): the default
// transition. On selected clips it goes on both ends; otherwise on the edit
// nearest the playhead on each track of that kind.
function addTransitions(kinds) {
  const want = (c) => kinds.includes(trackKind(c.track));
  const sel = tl.clips.filter((c) => tl.selected.has(c.id) && want(c));
  const changes = [];
  if (sel.length) {
    for (const c of sel) {
      changes.push([c, 'tin']);
      const n = nextAdjacent(c);
      changes.push(n ? [n, 'tin'] : [c, 'tout']);
    }
  } else {
    const t = tl.playhead;
    for (const tr of TRACKS) {
      if (!kinds.includes(tr.kind)) continue;
      let best = null;
      for (const c of tl.clips.filter((x) => x.track === tr.id)) {
        const cands = [[c.start, c, 'tin']];
        if (!nextAdjacent(c)) cands.push([clipEnd(c), c, 'tout']);
        for (const [p, clip, side] of cands) if (!best || Math.abs(p - t) < Math.abs(best[0] - t)) best = [p, clip, side];
      }
      if (best) changes.push([best[1], best[2]]);
    }
  }
  if (!changes.length) return;
  commit();
  for (const [c, side] of changes) {
    if (!(c[side] > 0)) c[`${side}Kind`] = 'dissolve';
    c[side] = DEFAULT_TRANSITION;
  }
  timelineChanged();
}

// Copy, paste at the playhead (overwrite), paste attributes.
let clipboard = [];
function copySelected() {
  const sel = tl.clips.filter((c) => tl.selected.has(c.id));
  if (!sel.length) return;
  const first = Math.min(...sel.map((c) => c.start));
  clipboard = sel.map((c) => ({ ...c, start: c.start - first }));
  setStatusHint(`Copied ${sel.length} clip${sel.length > 1 ? 's' : ''}`);
}
function cutSelected() { copySelected(); deleteSelected(false); }
function paste() {
  if (!clipboard.length) return;
  commit();
  const t = snapFrame(tl.playhead);
  const added = [];
  for (const c of clipboard) {
    const n = { ...c, id: tl.nextId++, start: snapFrame(t + c.start) };
    clearRange(n.track, n.start, clipEnd(n));
    tl.clips.push(n);
    added.push(n.id);
  }
  tl.selected = new Set(added);
  timelineChanged();
  programSeek(t + Math.max(...clipboard.map((c) => c.start + clipLen(c))));
}
function pasteAttributes() {
  if (!clipboard.length || !tl.selected.size) return;
  commit();
  for (const c of tl.clips) if (tl.selected.has(c.id)) c.effects = clipboard[0].effects;
  timelineChanged();
}

// M: add a marker at the playhead (or remove the one there).
function toggleMarker() {
  commit();
  const t = snapFrame(tl.playhead);
  const i = tl.markers.findIndex((x) => Math.abs(x - t) < 1e-6);
  if (i >= 0) tl.markers.splice(i, 1); else tl.markers.push(t);
  timelineChanged();
}

// Shift+E: turn the selected clips off and on.
function toggleEnable() {
  const sel = tl.clips.filter((c) => tl.selected.has(c.id));
  if (!sel.length) return;
  commit();
  const off = !sel.every((c) => c.disabled);
  for (const c of sel) c.disabled = off;
  timelineChanged();
}
