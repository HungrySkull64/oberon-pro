'use strict';
// The tracks as data: how many there are, their names and heights, and the
// switches on each (mute, solo, lock, hide). TRACKS (timeline.js) holds them in
// the order they are shown, top to bottom: V3 V2 V1, then A1 A2 A3. No page
// elements here; header drawing is in track-heads.js.

const MAX_TRACKS = 30; // of each kind
const START_TRACKS = 3; // of each kind
// A sound starts out taller: its left and right are drawn above each other.
const TRACK_HEIGHT = { min: 30, start: { video: 54, audio: 84 }, max: 180 };

const newTrack = (kind, n) => ({
  id: `${kind === 'video' ? 'V' : 'A'}${n}`,
  kind,
  name: '',
  h: TRACK_HEIGHT.start[kind],
  mute: false,
  solo: false,
  lock: false,
  hide: false,
});

const trackById = (id) => TRACKS.find((t) => t.id === id);
const tracksOf = (kind) => TRACKS.filter((t) => t.kind === kind);
const trackNumber = (id) => +id.slice(1);
const trackLabel = (t) => t.name || t.id;

// Puts tracks in display order: video highest number first, then audio lowest first.
function sortTracks(list) {
  const v = list.filter((t) => t.kind === 'video').sort((a, b) => trackNumber(b.id) - trackNumber(a.id));
  const a = list.filter((t) => t.kind === 'audio').sort((x, y) => trackNumber(x.id) - trackNumber(y.id));
  return [...v, ...a];
}

// Replaces every track (opening a project, undo). Copies, so callers can keep theirs.
function setTracks(list) {
  TRACKS.splice(0, TRACKS.length, ...wholeTracks(list));
}

// In order, with everything a track has.
const wholeTracks = (list) => sortTracks(list.map((t) => ({ ...newTrack(t.kind, trackNumber(t.id)), ...t })));

function defaultTracks() {
  const list = [];
  for (let n = 1; n <= START_TRACKS; n++) list.push(newTrack('video', n), newTrack('audio', n));
  return sortTracks(list);
}

// Adds a track of a kind, numbered after the highest; false at the cap.
function addTrack(kind) {
  const have = tracksOf(kind);
  if (have.length >= MAX_TRACKS) return false;
  const n = Math.max(0, ...have.map((t) => trackNumber(t.id))) + 1;
  setTracks([...TRACKS, newTrack(kind, n)]);
  return true;
}

// Removes a track if it is empty and not the last of its kind. Says why not.
function removeTrack(id) {
  const t = trackById(id);
  if (!t) return 'There is no such track';
  if (tracksOf(t.kind).length <= 1) return `Keep at least one ${t.kind} track`;
  if (tl.clips.some((c) => c.track === id)) return `${trackLabel(t)} has clips on it; move or delete them first`;
  setTracks(TRACKS.filter((x) => x !== t));
  return null;
}

function setTrackHeight(id, h) {
  const t = trackById(id);
  if (t) t.h = Math.round(Math.max(TRACK_HEIGHT.min, Math.min(TRACK_HEIGHT.max, h)));
}

// How high each track is drawn, by id, with `high` pixels for all of them. `away`: the video
// tracks are out of sight. The sound tracks share what is left over; `held`, one that is
// being resized, takes none of it unless it is the only one.
function sharedHeights(list, high, away, held) {
  const drawn = new Map(list.map((t) => [t.id, away && t.kind === 'video' ? 0 : t.h]));
  const left = Math.floor(high - [...drawn.values()].reduce((a, b) => a + b, 0));
  const audio = list.filter((t) => t.kind === 'audio');
  const others = audio.filter((t) => t.id !== held);
  const sharing = others.length ? others : audio;
  if (left <= 0 || !sharing.length) return drawn;
  sharing.forEach((t, i) => {
    const share = Math.floor(left / sharing.length) + (i < left % sharing.length ? 1 : 0);
    drawn.set(t.id, t.h + share);
  });
  return drawn;
}

// The audio track that goes with a video track (V2 with A2), or the nearest
// one there is.
function soundTrackFor(videoId) {
  const audio = tracksOf('audio');
  const n = trackNumber(videoId);
  return (audio.find((t) => trackNumber(t.id) === n) || audio[audio.length - 1]).id;
}

// Is anything on this track heard? Muted tracks aren't, and when any track is
// soloed only soloed tracks are.
function trackHeard(id) {
  const t = trackById(id);
  if (!t || t.mute) return false;
  return !TRACKS.some((x) => x.solo) || t.solo;
}

const trackLocked = (id) => !!(trackById(id) || {}).lock;

// The track media goes on when none is asked for: V1 and A1, or the lowest
// numbered one left.
const baseTrack = (kind) => tracksOf(kind).sort((a, b) => trackNumber(a.id) - trackNumber(b.id))[0].id;

// The track for something from `start` to `end` that should lie on top of
// everything there: as low as it can be, but not the bottom track, which is for the
// video. Undefined if none is free.
function freeTrackOnTop(start, end) {
  const free = (tr) =>
    !tr.lock &&
    !tr.hide &&
    !tl.clips.some((c) => c.track === tr.id && c.start < end - 1e-9 && clipEnd(c) > start + 1e-9);
  const upper = tracksOf('video').slice(0, -1);
  const taken = upper.findIndex((tr) => !free(tr));
  const open = taken < 0 ? upper : upper.slice(0, taken);
  return open.at(-1)?.id;
}

// The same, on a new track if none is free.
function trackOnTop(start, end) {
  const free = freeTrackOnTop(start, end);
  if (free) return free;
  return addTrack('video') ? tracksOf('video')[0].id : null;
}
