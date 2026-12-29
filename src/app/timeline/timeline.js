'use strict';
// The timeline's data: tracks, clips, and undo. Clips are kept in seconds,
// snapped to the project's frames. No page elements here (draw.js draws it), so
// it can be tested on its own (test/timeline.test.js).

// Top to bottom; changed in place by tracks.js (setTracks, addTrack, ...).
const TRACKS = defaultTracks();

const tl = {
  // { id, m, track, start, in, out, effects, tin, tout, tinKind, disabled, use, link, speed, ramp, back,
  // followed }
  // (effects: see fx/catalog.js; tin and the like: fx/transition-span.js; use and link: links.js;
  // speed and back: speed.js; ramp: ramp.js; followed: subject/stick.js. in and out are seconds
  // of the media, start is seconds of the timeline)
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
const clipLen = (c) => (c.ramp ? rampTime(c.ramp, c.out) - rampTime(c.ramp, c.in) : (c.out - c.in) / (c.speed || 1));
// Seconds of the media played in one of the timeline; with a ramp, on average.
const speedOf = (c) => (c.ramp ? (c.out - c.in) / clipLen(c) : c.speed || 1);
const clipEnd = (c) => c.start + clipLen(c);
// Not simply as it was filmed or recorded.
const playsOtherwise = (c) => !!(c.speed || c.ramp || c.back);
// Where in its media clip c is at timeline time t, and the other way round.
const mediaTime = (c, t) =>
  c.ramp ? rampAt(c.ramp, rampSeconds(c, t)).s : firstOf(c) + wayOf(c) * (t - c.start) * speedOf(c);
const timeOfMedia = (c, s) => {
  if (!c.ramp) return c.start + (wayOf(c) * (s - firstOf(c))) / speedOf(c);
  return c.start + wayOf(c) * (rampTime(c.ramp, s) - rampTime(c.ramp, firstOf(c)));
};
// Where in its media the picture is that shows from timeline time t on. The same as
// mediaTime, but a frame shown backwards is over where it starts.
const pictureTime = (c, t) => mediaTime(c, c.back ? t + frameDur() : t);
const timeOfPicture = (c, s) => timeOfMedia(c, s) - (c.back ? frameDur() : 0);
// A clip that plays backwards starts at its out and ends at its in.
const wayOf = (c) => (c.back ? -1 : 1);
const firstOf = (c) => (c.back ? c.out : c.in);
const lastOf = (c) => (c.back ? c.in : c.out);
const rampSeconds = (c, t) => rampTime(c.ramp, firstOf(c)) + wayOf(c) * (t - c.start);
const speedNow = (c, t) => (c.ramp ? rampAt(c.ramp, rampSeconds(c, t)).v : speedOf(c));
// The media that clip c plays from timeline time a to b, and when it plays media x to y:
// [from, to], the earlier first.
const rising = (a, b) => (a <= b ? [a, b] : [b, a]);
const mediaSpan = (c, a, b) => rising(mediaTime(c, a), mediaTime(c, b));
const timeSpan = (c, x, y) => rising(timeOfMedia(c, x), timeOfMedia(c, y));
// What to change on clip c to start it at timeline time a and end it at b; where it
// isn't given, it stays exactly as it is.
function trimmedTo(c, a, b) {
  const first = a === undefined ? firstOf(c) : mediaTime(c, a);
  const last = b === undefined ? lastOf(c) : mediaTime(c, b);
  return { start: a ?? c.start, in: c.back ? last : first, out: c.back ? first : last };
}
// Makes clip c last `len` seconds from the first of its media on.
function setLength(c, len) {
  c.out = c.ramp ? rampAt(c.ramp, rampTime(c.ramp, c.in) + len).s : c.in + len * speedOf(c);
}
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

// ---------- Neighbours ----------

let edges = null; // where every clip starts and ends, while withNeighbours runs

// The clip that ends exactly where c starts (or starts where c ends), on c's track.
const touches = (c, x, gap) => x.track === c.track && x !== c && Math.abs(gap) < 1e-6;
const prevAdjacent = (c) => clipsBy('ends', c.track, c.start).find((x) => touches(c, x, clipEnd(x) - c.start));
const nextAdjacent = (c) => clipsBy('starts', c.track, clipEnd(c)).find((x) => touches(c, x, x.start - clipEnd(c)));

// Runs `job`, which asks for the neighbours of many clips: they are looked up rather than
// searched for among all clips each time. It must not move clips or change their length.
function withNeighbours(job) {
  const before = edges;
  edges = { clips: tl.clips, starts: clipsByTime((c) => c.start), ends: clipsByTime(clipEnd) };
  try {
    return job();
  } finally {
    edges = before;
  }
}

const edgeKey = (track, cell) => `${track} ${cell}`;
const cellOf = (t) => Math.floor(t * 1000);

// The clips by track and thousandth of a second. One within a hair of the next is there too.
function clipsByTime(timeOf) {
  const found = new Map();
  for (const c of tl.clips) {
    const t = timeOf(c);
    for (const cell of new Set([cellOf(t - 2e-6), cellOf(t + 2e-6)])) {
      const key = edgeKey(c.track, cell);
      if (found.has(key)) found.get(key).push(c);
      else found.set(key, [c]);
    }
  }
  return found;
}

// Those that may start (or end) at t on a track, in the order of the timeline's list.
function clipsBy(edge, track, t) {
  if (edges?.clips !== tl.clips) return tl.clips;
  return edges[edge].get(edgeKey(track, cellOf(t))) || [];
}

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
  withNeighbours(() => {
    for (const c of tl.clips) {
      const p = prevAdjacent(c);
      c.tin = Math.max(0, Math.min(c.tin || 0, clipLen(c), p ? clipLen(p) : Infinity));
      c.tout = Math.max(0, Math.min(c.tout || 0, clipLen(c)));
    }
  });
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
