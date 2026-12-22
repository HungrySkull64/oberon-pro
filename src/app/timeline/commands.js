'use strict';
// What the editing keys and buttons do, in Premiere's way: insert and overwrite
// from the Source viewer, lift and extract, trims to the playhead, transitions,
// markers, and jumping between edit points.
const DEFAULT_TRANSITION = 1; // seconds, Premiere's default

// ---------- Edit points ----------

// Every clip edge on the timeline, sorted.
function editPoints() {
  const pts = new Set([0]);
  for (const c of tl.clips) {
    // On whole frames, so a trim to an edit point lands exactly on clip edges.
    pts.add(snapFrame(c.start));
    pts.add(snapFrame(clipEnd(c)));
  }
  return [...pts].sort((a, b) => a - b);
}

// Up / Down arrows: previous / next edit point.
function goToEdit(dir) {
  const t = tl.playhead;
  const pts = editPoints();
  const p = dir < 0 ? pts.filter((x) => x < t - 1e-6).pop() : pts.find((x) => x > t + 1e-6);
  if (p !== undefined) {
    setMode('timeline');
    programSeek(p);
    followPlayhead();
  }
}

// ---------- Insert, overwrite, lift, extract, trim ----------

// , (insert) and . (overwrite): put the Source clip's In-Out at the playhead.
function sourceToTimeline(insert) {
  const m = src.m;
  if (!m || !m.info) {
    setStatusHint('Click a clip in Media first, then insert it');
    return;
  }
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
  if (insert)
    setStatusHint(
      after.length
        ? `Insert: added ${secs} at the playhead and pushed ${after.length} clip${after.length > 1 ? 's' : ''} to the right`
        : `Insert: added ${secs} at the playhead (nothing after it to push)`,
    );
  else
    setStatusHint(
      covered.length
        ? `Overwrite: laid ${secs} over what was there; nothing moved`
        : `Overwrite: added ${secs} at the playhead (nothing underneath to replace)`,
    );
  setMode('timeline');
  programSeek(t + (b - a));
  followPlayhead();
}

// ; (lift) and ' (extract): take out the timeline's In-Out range.
function liftExtract(extract) {
  if (tl.markIn === null && tl.markOut === null) {
    setStatusHint('Mark an In (I) and Out (O) on the timeline first');
    return;
  }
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

// ---------- Transitions ----------

// Ctrl+D (video), Ctrl+Shift+D (audio), Shift+D (both): the default
// transition. On selected clips it goes on both ends; otherwise on the edit
// nearest the playhead on each track of that kind.
function addTransitions(kinds) {
  const chosen = selectedClips().filter((c) => kinds.includes(trackKind(c.track)));
  const tracks = TRACKS.filter((tr) => kinds.includes(tr.kind) && !tr.lock);
  const ends = chosen.length
    ? chosen.flatMap(bothEnds)
    : tracks.map((tr) => endNearest(tl.playhead, tr.id)).filter(Boolean);
  if (!ends.length) return;
  commit();
  for (const { clip, side } of ends) {
    if (!(clip[side] > 0)) clip[`${side}Kind`] = 'dissolve';
    clip[side] = DEFAULT_TRANSITION;
  }
  timelineChanged();
}

// The two ends of a clip, as { clip, side: 'tin' or 'tout' }. Where the next clip
// touches it, the transition between them belongs to that clip's start.
function bothEnds(c) {
  const next = nextAdjacent(c);
  return [{ clip: c, side: 'tin' }, next ? { clip: next, side: 'tin' } : { clip: c, side: 'tout' }];
}

// The clip end on a track that is nearest to t, or undefined if it has no clips.
function endNearest(t, track) {
  const ends = tl.clips
    .filter((c) => c.track === track)
    .flatMap((c) => {
      const start = { clip: c, side: 'tin', at: c.start };
      return nextAdjacent(c) ? [start] : [start, { clip: c, side: 'tout', at: clipEnd(c) }];
    });
  return ends.sort((a, b) => Math.abs(a.at - t) - Math.abs(b.at - t))[0];
}

// ---------- Marks and switches ----------

// X: mark the clip under the playhead (top track first) as In-Out.
function markClip() {
  const t = tl.playhead;
  const c = TRACKS.map((tr) => tl.clips.find((x) => x.track === tr.id && isAt(x, t))).find(Boolean);
  if (c) markAround(c);
}

function markAround(c) {
  tl.markIn = c.start;
  tl.markOut = clipEnd(c);
  renderRuler();
  refreshTransport();
}

// M: add a marker at the playhead (or remove the one there).
function toggleMarker() {
  commit();
  const t = snapFrame(tl.playhead);
  const i = tl.markers.findIndex((x) => Math.abs(x - t) < 1e-6);
  if (i >= 0) tl.markers.splice(i, 1);
  else tl.markers.push(t);
  timelineChanged();
}

// Shift+E: turn the selected clips off and on.
function toggleEnable() {
  const sel = selectedClips();
  if (!sel.length) return;
  commit();
  const off = !sel.every((c) => c.disabled);
  for (const c of sel) c.disabled = off;
  timelineChanged();
}

$('do-insert').addEventListener('click', () => sourceToTimeline(true));
$('do-overwrite').addEventListener('click', () => sourceToTimeline(false));
