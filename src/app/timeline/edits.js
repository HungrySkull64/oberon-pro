'use strict';
// The basic edits every command and drag is made of: adding, clearing, cutting
// and deleting clips, and opening and closing gaps. Dropping or moving a clip
// over another overwrites it, like Premiere's overwrite edit.
// Clears [a, b) on a track, cutting into or removing whatever is there.
function clearRange(track, a, b, keep = new Set()) {
  const out = [];
  for (const c of tl.clips) {
    if (c.track !== track || keep.has(c.id) || clipEnd(c) <= a + 1e-9 || c.start >= b - 1e-9) {
      out.push(c);
      continue;
    }
    if (c.start < a - 1e-9) out.push({ ...c, out: c.in + (a - c.start), tout: 0 });
    if (clipEnd(c) > b + 1e-9) {
      const cut = b - c.start;
      out.push({ ...c, id: c.start < a - 1e-9 ? tl.nextId++ : c.id, start: b, in: c.in + cut, tin: 0 });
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
  const c = {
    id: tl.nextId++,
    m,
    track: trackFor(m, track),
    start: snapFrame(start),
    in: a,
    out: b,
    effects: [],
    tin: 0,
    tout: 0,
    disabled: false,
  };
  clearRange(c.track, c.start, clipEnd(c));
  tl.clips.push(c);
  tl.selected = new Set([c.id]);
  timelineChanged();
  return c;
}

function splitClip(c, t) {
  const right = { ...c, id: tl.nextId++, start: t, in: c.in + (t - c.start), tin: 0 };
  c.out = c.in + (t - c.start);
  c.tout = 0;
  tl.clips.push(right);
  return right;
}

// Cuts clips at t: the selected ones, or every clip there if none is selected
// (or if allTracks).
function splitAt(t, allTracks) {
  t = snapFrame(t);
  const useSel = !allTracks && tl.selected.size > 0;
  const hit = tl.clips.filter((c) => crosses(c, t) && (!useSel || tl.selected.has(c.id)));
  if (!hit.length) return;
  commit();
  for (const c of hit) splitClip(c, t);
  timelineChanged();
}

// Opens a gap of `len` at t on every track (sync lock), cutting clips that cross t.
function openGap(t, len) {
  for (const c of [...tl.clips]) if (crosses(c, t)) splitClip(c, t);
  for (const c of tl.clips) if (c.start >= t - 1e-9) c.start = snapFrame(c.start + len);
}

// Removes [a, b) from every track; with close, everything after slides left.
function removeRange(a, b, close) {
  for (const tr of TRACKS) clearRange(tr.id, a, b);
  if (close) for (const c of tl.clips) if (c.start >= b - 1e-9) c.start = snapFrame(c.start - (b - a));
}

function deleteSelected(ripple) {
  const gone = selectedClips();
  if (!gone.length) return;
  commit();
  tl.clips = tl.clips.filter((c) => !tl.selected.has(c.id));
  if (ripple) {
    // Close each gap on its own track, last first so earlier shifts stay right.
    for (const g of gone.sort((a, b) => b.start - a.start)) {
      const len = clipLen(g);
      for (const c of tl.clips)
        if (c.track === g.track && c.start >= clipEnd(g) - 1e-9) c.start = snapFrame(c.start - len);
    }
  }
  tl.selected.clear();
  timelineChanged();
}
