'use strict';
// The timeline's data: tracks, clips, and undo. Clips are kept in seconds,
// snapped to the project's frames. No page elements here (draw.js draws it), so
// it can be tested on its own (test/timeline.test.js).

// Top to bottom; changed in place by tracks.js (setTracks, addTrack, ...).
const TRACKS = defaultTracks();

const tl = {
  // { id, m, track, start, in, out, effects, tin, tout, tinKind, disabled, use, link, speed }
  // (effects: see fx/catalog.js; tin and the like: fx/transition-span.js; use and link: links.js;
  // speed: speed.js. in and out are seconds of the media, start is seconds of the timeline)
  clips: [],
  selected: new Set(),
  trans: null, // the transition picked, while no clip is: see fx/transition-span.js
  playhead: 0,
  zoom: 60, // pixels per second
  snap: true,
  linked: true, // Linked Selection: picking a picture also picks its sound
  tool: 'select',
  markIn: null,
  markOut: null,
  markers: [],
  undo: [],
  redo: [],
  nextId: 1,
  nextLink: 1,
};

const frameDur = () => 1 / project.fps;
const snapFrame = (t) => Math.max(0, Math.round(t * project.fps) / project.fps);
const speedOf = (c) => c.speed || 1; // seconds of the media played in one of the timeline
const clipLen = (c) => (c.out - c.in) / speedOf(c);
const clipEnd = (c) => c.start + clipLen(c);
// Where in its media clip c is at timeline time t, and the other way round.
const mediaTime = (c, t) => c.in + (t - c.start) * speedOf(c);
const timeOfMedia = (c, s) => c.start + (s - c.in) / speedOf(c);
const trackKind = (id) => TRACKS.find((t) => t.id === id).kind;
const tlDuration = () => tl.clips.reduce((d, c) => Math.max(d, clipEnd(c)), 0);
// Media that looks the same at any time, so a clip of it can be any length.
const isStill = (m) => m.kind === 'image' || m.kind === 'made';
// An edit placed in another (sequences/sequences.js).
const isSequence = (m) => m.kind === 'sequence';
const mediaLength = (m) => (isStill(m) ? Infinity : (m.info && m.info.duration) || 0);
const clipById = (id) => tl.clips.find((c) => c.id === id);
// Clips on locked tracks never count as selected: nothing may change them.
const selectedClips = () => tl.clips.filter((c) => tl.selected.has(c.id) && !trackLocked(c.track));
const unlocked = (c) => !trackLocked(c.track);
// Does t fall inside the clip, not just on its edge?
const crosses = (c, t) => c.start < t - 1e-9 && clipEnd(c) > t + 1e-9;
// Is the clip playing at t? (Its first moment counts, its last doesn't.)
const isAt = (c, t) => c.start <= t + 1e-9 && clipEnd(c) > t + 1e-9;
const trackEnd = (track) => tl.clips.filter((c) => c.track === track).reduce((d, c) => Math.max(d, clipEnd(c)), 0);
// The clip that ends exactly where c starts (or starts where c ends), on c's track.
const prevAdjacent = (c) =>
  tl.clips.find((x) => x.track === c.track && x !== c && Math.abs(clipEnd(x) - c.start) < 1e-6);

const nextAdjacent = (c) =>
  tl.clips.find((x) => x.track === c.track && x !== c && Math.abs(x.start - clipEnd(c)) < 1e-6);

// ---------- Undo ----------

function snapshot() {
  return {
    clips: tl.clips.map((c) => ({ ...c })),
    markers: [...tl.markers],
    tracks: TRACKS.map((t) => ({ ...t })),
    settings: { ...project },
  };
}

function restore(s) {
  tl.clips = s.clips;
  tl.markers = s.markers;
  setTracks(s.tracks);
  useSettings(s.settings);
  tl.selected = new Set([...tl.selected].filter((id) => clipById(id)));
}

// Makes one undo step. `before`: how the timeline was, if it has changed already.
function commit(before = snapshot()) {
  tl.undo.push(before);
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

// ---------- After an edit ----------

// Keeps transitions possible: a crossfade can't be longer than either clip, and
// a fade not longer than its clip.
function fitTransitions() {
  for (const c of tl.clips) {
    const p = prevAdjacent(c);
    c.tin = Math.max(0, Math.min(c.tin || 0, clipLen(c), p ? clipLen(p) : Infinity));
    c.tout = Math.max(0, Math.min(c.tout || 0, clipLen(c)));
  }
}

// Rounding can leave a clip a tiny fraction of a frame long after a cut that
// lands on an edge; such a clip can't be seen or used, so it goes.
function dropSlivers() {
  tl.clips = tl.clips.filter((c) => clipLen(c) >= frameDur() / 2);
}

// Called after every edit: redraw, and let the viewer and the Adjust panel catch up.
function timelineChanged() {
  checkPlaced();
  dropSlivers();
  repairLinks();
  fitTransitions();
  renderTimeline();
  programEdited();
  renderEffects();
}

// Redraws what shows which clips or transitions are picked. The edit is the same.
function selectionChanged() {
  renderTimeline();
  renderEffects();
}
