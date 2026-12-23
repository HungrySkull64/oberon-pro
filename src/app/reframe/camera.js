'use strict';
// The camera of the Reframe effect: which part of a clip's picture fills the frame. It holds
// still while the subject stays about where it is, glides after it when it goes, and jumps
// where the video cuts to another shot. No page elements here (test/reframe.test.js).
//
// Places and sizes are 0 to 1 over the clip's picture.

// How far the subject may stray before the camera moves, as a share of what is in view, and
// how long a move takes, in seconds. Both for the calmest camera and for the liveliest.
const STRAY = { calm: 0.3, lively: 0 };
const EASE = { calm: 1.1, lively: 0.15 };
const KEEP_IN = 0.3; // the subject's middle is never further than this from the view's
const HEADROOM = 0.42; // of a subject taller than the view, its top is this far above the middle

const blendOf = (range, steady) => range.lively + (range.calm - range.lively) * (steady / 100);

// The part of the picture the frame shows at 100%, just filled: [width, height].
function viewOf(media, frame) {
  const k = frame.w / frame.h / (media.w / media.h);
  return k < 1 ? [k, 1] : [1, 1 / k];
}

// Where a value that wanders rests: [{ from, to, v }], one after another. Each lasts for as
// long as all of the values [time, v] are within `stray` of its middle.
function restsOf(values, stray, [start, end]) {
  const rests = [];
  let [low, high] = [Infinity, -Infinity];
  values.forEach(([t, v], i) => {
    const [l, h] = [Math.min(low, v), Math.max(high, v)];
    if (i && h - l <= 2 * stray) {
      [low, high] = [l, h];
      rests.at(-1).v = (l + h) / 2;
      return;
    }
    const from = i ? (values[i - 1][0] + t) / 2 : start;
    if (i) rests.at(-1).to = from;
    [low, high] = [v, v];
    rests.push({ from, to: end, v });
  });
  return rests;
}

// How much of a bell curve around 0 lies before x.
const bellBefore = (x) => 1 / (1 + Math.exp(-1.702 * x));

// The resting places as one smooth move, at time t: each counts for as much of a bell curve
// `ease` wide around t as it covers.
function easedAt(rests, t, ease) {
  let [sum, all] = [0, 0];
  for (const { from, to, v } of rests) {
    if (to < t - 6 * ease || from > t + 6 * ease) continue;
    const part = bellBefore((to - t) / ease) - bellBefore((from - t) / ease);
    sum += part * v;
    all += part;
  }
  return all ? sum / all : rests[0].v;
}

// What there is to follow in each shot of a track, for a view of that size and a camera so
// steady: [{ from, to, seen, across, top, bottom }], times in the media's seconds.
function shotPaths(track, view, steady) {
  const seconds = (frame) => (frame * track.rate[1]) / track.rate[0];
  const stray = blendOf(STRAY, steady);
  return shotsOf(track).map(([first, end]) => {
    const looks = track.looks.filter(([f]) => f >= first && f < end);
    const span = [seconds(first), seconds(end)];
    const path = (i, size) => {
      const values = looks.map((l) => [seconds(l[0]), l[i]]);
      return restsOf(values, stray * size, span);
    };
    return {
      ...{ from: span[0], to: span[1], seen: looks.map((l) => [seconds(l[0]), l[5]]) },
      ...{ across: path(5, view[0]), top: path(2, view[1]), bottom: path(4, view[1]) },
    };
  });
}

const pathsKept = new WeakMap(); // track -> { how, paths }, or null for a damaged one
function pathsOf(track, view, steady) {
  if (!track || typeof track !== 'object') return null;
  const how = `${view} ${steady}`;
  const kept = pathsKept.get(track);
  if (kept?.how === how) return kept.paths;
  const paths = kept || isTrack(track) ? shotPaths(track, view, steady) : null;
  pathsKept.set(track, { how, paths });
  return paths;
}

// The value between two of [[time, v], ...] at t.
function valueBetween(list, t) {
  const i = list.findIndex(([at]) => at > t);
  if (i === 0) return list[0][1];
  if (i < 0) return list.at(-1)[1];
  const [[a, v], [b, w]] = [list[i - 1], list[i]];
  return v + ((w - v) * (t - a)) / (b - a);
}

const heldIn = (v, low, high) => Math.max(low, Math.min(high, v));

// Where the camera points at media time t: the middle of what it sees, [x, y]. Without a
// subject it is the middle of the picture. `size`: of the view then.
function aimAt(paths, t, size, steady) {
  const shot = paths && (paths.find((s) => t < s.to - 1e-6) || paths.at(-1));
  if (!shot?.seen.length) return [0.5, 0.5];
  const ease = blendOf(EASE, steady);
  const at = heldIn(t, shot.from, shot.to);
  const [x, top, bottom] = [shot.across, shot.top, shot.bottom].map((rests) => easedAt(rests, at, ease));
  const subject = valueBetween(shot.seen, at);
  const most = KEEP_IN * size[0];
  const tall = bottom - top > size[1] * 0.9;
  return [heldIn(x, subject - most, subject + most), tall ? top + HEADROOM * size[1] : (top + bottom) / 2];
}

// The part of the picture to show at media time t: { x, y, w, h }, always inside it.
// `p`: the effect's values. media and frame: { w, h }.
function cameraAt(p, t, media, frame) {
  const view = viewOf(media, frame);
  const [w, h] = view.map((v) => v / (Math.max(100, p.size) / 100));
  const [x, y] = aimAt(pathsOf(p.track, view, p.steady), t, [w, h], p.steady);
  return {
    x: heldIn(x + (p.x / 100) * w - w / 2, 0, 1 - w),
    y: heldIn(y + (p.y / 100) * h - h / 2, 0, 1 - h),
    ...{ w, h },
  };
}
