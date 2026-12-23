'use strict';
// Where the subject of a clip is, seen a few times a second (src/main/subject/watcher.js):
// what the Reframe effect points its camera by. No page elements here (test/reframe.test.js).
//
// A track is { rate: [frames, seconds], first, end, looks, cuts, picked }. It covers frames
// `first` to `end` (not included) of its video. A look is [frame, left, top, right, bottom,
// middle], places from 0 to 1 over the picture; where the subject was gone there is none.
// `cuts` are the frames where another shot starts, and `picked` those where the subject was
// picked by hand. Tracks are never changed: new looks make a new one.

const isPlace = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
const isLook = (l) => Array.isArray(l) && l.length === 6 && Number.isInteger(l[0]) && l.slice(1).every(isPlace);
const inOrder = (frames) => frames.every((f, i) => Number.isInteger(f) && (!i || f > frames[i - 1]));

const isTrack = (t) =>
  !!t &&
  [t.rate, t.looks, t.cuts, t.picked].every(Array.isArray) &&
  t.rate.length === 2 &&
  t.rate.every((v) => v > 0) &&
  inOrder([t.first, t.end]) &&
  t.looks.every(isLook) &&
  inOrder(t.looks.map(([frame]) => frame)) &&
  inOrder(t.cuts);

// A track of what the watcher told: looks { frame, box } and cuts { frame, cut }.
function trackFrom(told, { rate, first, end }) {
  const looks = told.filter((l) => l.box).map(({ frame, box }) => [frame, ...box]);
  looks.sort((a, b) => a[0] - b[0]);
  const cuts = told.filter((l) => l.cut).map((l) => l.frame);
  return { rate, first, end, looks, cuts, picked: [] };
}

// The shots, as [first, end) frames.
function shotsOf({ first, end, cuts }) {
  const edges = [first, ...cuts.filter((f) => f > first && f < end), end];
  return edges.slice(1).map((to, i) => [edges[i], to]);
}

// The frames that a pick in `frame` is for: its shot, but not back past an earlier pick.
// null: the track doesn't cover that frame.
function framesOfPick(track, frame) {
  const shot = shotsOf(track).find(([from, to]) => frame >= from && frame < to);
  if (!shot) return null;
  const earlier = track.picked.filter((f) => f >= shot[0] && f < frame);
  return [earlier.length ? frame : shot[0], shot[1]];
}

// The track with what was told of frames `from` to `to` instead of what it had there.
function trackWith(track, told, [from, to], frame) {
  const outside = (f) => f < from || f >= to;
  const { looks } = trackFrom(told, track);
  return {
    ...track,
    looks: [...track.looks.filter(([f]) => outside(f)), ...looks].sort((a, b) => a[0] - b[0]),
    picked: [...track.picked.filter((f) => outside(f) && f !== frame), frame].sort((a, b) => a - b),
  };
}
