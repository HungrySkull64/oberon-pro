'use strict';
// The basic edits every command and drag is made of: adding, clearing, cutting
// and deleting clips, and opening and closing gaps. Dropping or moving a clip
// over another overwrites it, like Premiere's overwrite edit.

// Clears [a, b) on a track, cutting into or removing whatever is there.
function clearRange(track, a, b, keep = new Set()) {
  if (trackLocked(track)) return;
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

// The track media goes on: the one asked for if it fits, else V1 or A1. A video
// with sound may go on an audio track too, as its sound alone.
function trackFor(m, wanted) {
  const kind = m.kind === 'audio' ? 'audio' : 'video';
  if (wanted && (trackKind(wanted) === kind || (trackKind(wanted) === 'audio' && hasPictureAndSound(m)))) return wanted;
  return baseTrack(kind);
}

// A clip of media m that shows [a, b) of it, with nothing done to it yet.
const newClip = (m, track, start, a, b) => ({
  id: tl.nextId++,
  m,
  track,
  start: snapFrame(start),
  in: a,
  out: b,
  effects: [],
  tin: 0,
  tout: 0,
  disabled: false,
});

// Puts media on the timeline (overwriting), using [inPt, outPt) of it if given.
// A video with sound goes on as a linked picture and sound pair (see links.js);
// returns the picture (or the only clip).
function addClip(m, track, start, inPt, outPt, noCommit) {
  const len = m.kind === 'image' ? STILL_SECONDS : snapFrame(mediaLength(m));
  const a = inPt === undefined || inPt === null ? 0 : inPt;
  let b = outPt === undefined || outPt === null ? (m.kind === 'image' ? a + STILL_SECONDS : len) : outPt;
  if (m.kind !== 'image') b = Math.min(b, len);
  if (!(b - a > 0)) return null;
  if (trackLocked(trackFor(m, track))) {
    setStatusHint(`${trackLabel(trackById(trackFor(m, track)))} is locked`);
    return null;
  }
  if (!noCommit) commit();
  const c = newClip(m, trackFor(m, track), start, a, b);
  let added = [c];
  if (hasPictureAndSound(m) && trackKind(c.track) === 'video') added = linkedPair(c, soundTrackFor(c.track));
  else if (hasPictureAndSound(m)) c.use = 'audio';
  for (const x of added) {
    clearRange(x.track, x.start, clipEnd(x));
    tl.clips.push(x);
  }
  tl.selected = new Set(added.map((x) => x.id));
  timelineChanged();
  return added[0];
}

function splitClip(c, t) {
  const right = { ...c, id: tl.nextId++, start: t, in: c.in + (t - c.start), tin: 0 };
  c.out = c.in + (t - c.start);
  c.tout = 0;
  tl.clips.push(right);
  if (c.caption) shareWords(c, right);
  return right;
}

// Cuts clips at t: the selected ones, or every clip there if none is selected
// (or if allTracks).
function splitAt(t, allTracks) {
  t = snapFrame(t);
  const useSel = !allTracks && tl.selected.size > 0;
  const hit = withLinked(useSel ? selectedClips() : tl.clips).filter((c) => unlocked(c) && crosses(c, t));
  if (!hit.length) return;
  commit();
  for (const c of hit) splitClip(c, t);
  timelineChanged();
}

// The clips the Cut tool cuts at t when clicking `clicked`: just that clip
// ('one'), that clip and its linked half ('linked', the default), or every
// track ('all'). Locked tracks are never cut.
function clipsToCut(clicked, t, how) {
  let from = [clicked];
  if (how === 'all') from = tl.clips;
  else if (how === 'linked') from = withLinked(from);
  return from.filter((c) => unlocked(c) && crosses(c, t));
}

// Opens a gap of `len` at t on every track (sync lock), cutting clips that cross t.
function openGap(t, len) {
  for (const c of tl.clips.filter(unlocked)) if (crosses(c, t)) splitClip(c, t);
  for (const c of tl.clips.filter(unlocked)) if (c.start >= t - 1e-9) c.start = snapFrame(c.start + len);
}

// Removes [a, b) from every track; with close, everything after slides left.
function removeRange(a, b, close) {
  for (const tr of TRACKS) clearRange(tr.id, a, b);
  if (close) for (const c of tl.clips.filter(unlocked)) if (c.start >= b - 1e-9) c.start = snapFrame(c.start - (b - a));
}

function deleteSelected(ripple) {
  const gone = selectedClips();
  if (!gone.length) {
    removeTransitions(pickedTransitions());
    return;
  }
  commit();
  const partners = new Map(gone.map((g) => [g.id, linkedClip(g)]));
  tl.clips = tl.clips.filter((c) => !gone.includes(c));
  if (ripple) closeGaps(gone, partners);
  tl.selected.clear();
  timelineChanged();
}
