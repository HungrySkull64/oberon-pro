'use strict';
// Picking a subject: what clicks and boxes on the picture mean, and which frames to follow
// it through. No page elements here (test/subject-picks.test.js); picking.js is the mouse
// and src/main/subject/ finds what was picked.
//
// A thing is { points: [[x, y, kind]], base }, as src/main/subject/follower.js says. Places
// are 0 to 1 over the picture. Lists and things are replaced, never changed.

const POINT = { off: 0, on: 1, boxStart: 2, boxEnd: 3 };
const EDGE_LEVEL = 7.5; // of an outline's 0 to 15

const levelAt = (outline, [x, y]) => {
  const side = Math.sqrt(outline.length);
  const cell = (v) => Math.max(0, Math.min(side - 1, Math.floor(v * side)));
  return outline[cell(y) * side + cell(x)];
};
const isInside = (outline, place) => levelAt(outline, place) > EDGE_LEVEL;

// `size`: 0 for the largest thing there to 2 for the smallest, or undefined for the likeliest.
const thingAt = ([x, y], size) => ({ points: [[x, y, POINT.on]], ...(size !== undefined && { size }) });
// What a click takes out of an outline: a piece of it, unless a size was asked for.
const pieceAt = (place, size, within) => (size === undefined ? { ...thingAt(place), within } : thingAt(place, size));

// The size after the mouse wheel was turned: `by` 1 for smaller, -1 for larger.
const turnedSize = (size, by) => Math.max(0, Math.min(2, (size ?? 0) + by));

// The thing in a box dragged from one corner to the other.
function thingInBox([x0, y0], [x1, y1]) {
  const [left, right] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [top, bottom] = [Math.min(y0, y1), Math.max(y0, y1)];
  return {
    points: [
      [left, top, POINT.boxStart],
      [right, bottom, POINT.boxEnd],
    ],
  };
}

// What is left of an outline without another, or null if that is next to nothing.
const LEFT_LEAST = 0.1; // of what it was
function outlineWithout(outline, gone) {
  const left = outline.map((level, i) => Math.min(level, 15 - gone[i]));
  const size = (o) => o.reduce((n, level) => n + (level > EDGE_LEVEL), 0);
  return size(left) > size(outline) * LEFT_LEAST ? left : null;
}

// Takes `gone` out of all that is picked. What it touches goes on as its outline alone, and
// is `loose` until its new edge has been tidied.
function withoutPiece({ things, outlines }, gone) {
  const touched = (o) => o.some((level, i) => level > EDGE_LEVEL && gone[i] > EDGE_LEVEL);
  const left = outlines.map((o) => (touched(o) ? outlineWithout(o, gone) : o));
  const kept = things.map((thing, i) => (left[i] === outlines[i] ? thing : { points: [], base: left[i], loose: true }));
  return { things: kept.filter((_, i) => left[i]), outlines: left.filter(Boolean) };
}

// Adds a painted outline to the thing it covers most of, or as a thing by itself.
function withPainted({ things, outlines }, painted) {
  const shared = outlines.map((o) => o.reduce((n, v, i) => n + (v > EDGE_LEVEL && painted[i] > EDGE_LEVEL), 0));
  const most = Math.max(0, ...shared);
  const at = most ? shared.indexOf(most) : things.length;
  const base = most ? outlineAround([outlines[at], painted]) : painted;
  const put = (list, v) => [...list.slice(0, at), v, ...list.slice(at + 1)];
  return { things: put(things, { points: [], base }), outlines: put(outlines, base) };
}

// One outline around all of them, or null for none.
function outlineAround(outlines) {
  if (!outlines.length) return null;
  const all = Uint8Array.from(outlines[0]);
  for (const o of outlines.slice(1)) for (let i = 0; i < all.length; i++) if (o[i] > all[i]) all[i] = o[i];
  return all;
}

// The box around what is inside, [left, top, right, bottom] from 0 to 1, or null.
function boundsOf(outline) {
  const side = Math.sqrt(outline.length);
  let [left, top, right, bottom] = [side, side, 0, 0];
  outline.forEach((level, i) => {
    if (level <= EDGE_LEVEL) return;
    const [x, y] = [i % side, Math.floor(i / side)];
    [left, top] = [Math.min(left, x), Math.min(top, y)];
    [right, bottom] = [Math.max(right, x + 1), Math.max(bottom, y + 1)];
  });
  return right ? [left, top, right, bottom].map((v) => v / side) : null;
}

// Paints a stroke from place a to b on an outline, which it changes. `radius` is a share of
// the picture's width, and `shape` is the picture's width over its height.
function paintStroke(outline, a, b, radius, shape) {
  const side = Math.sqrt(outline.length);
  const [ax, ay, bx, by] = [a[0], a[1] / shape, b[0], b[1] / shape];
  const long = (bx - ax) ** 2 + (by - ay) ** 2;
  for (let i = 0; i < outline.length; i++) {
    const [x, y] = [((i % side) + 0.5) / side, (Math.floor(i / side) + 0.5) / side / shape];
    const along = long ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long)) : 0;
    const away = Math.hypot(x - ax - along * (bx - ax), y - ay - along * (by - ay));
    const level = Math.max(0, Math.min(15, Math.round(EDGE_LEVEL + (radius - away) * side * 4)));
    if (level > outline[i]) outline[i] = level;
  }
}

// The frames of its video that a clip shows from media time `from` to `to`: [first, end).
function framesShown(from, to, fps, length) {
  const last = Number.isFinite(length) ? Math.max(1, Math.ceil(length * fps - 1e-3)) : Infinity;
  const first = Math.max(0, Math.min(last - 1, Math.floor(from * fps + 1e-6)));
  return [first, Math.max(first + 1, Math.min(last, Math.ceil(to * fps - 1e-6)))];
}

// Where to follow from `frame`, as [{ frame, end }]: ahead up to `end` (not included), or
// back down to it. The first time, both ways. After that a pick is a correction, which
// carries on away from the first pick until the next one.
function waysToFollow(frame, [first, end], picked) {
  const ahead = { frame, end };
  const back = { frame, end: first };
  const others = picked.filter((f) => f !== frame);
  const ways = [];
  if (!others.length) ways.push(ahead, back);
  else {
    const start = picked[0];
    if (frame >= start) ways.push({ frame, end: Math.min(end, ...others.filter((f) => f > frame)) });
    if (frame <= start)
      ways.push({ frame, end: Math.max(first, ...others.filter((f) => f < frame).map((f) => f + 1)) });
  }
  return ways.filter((way) => (way.end > frame ? way.end - frame > 1 : way.end < frame));
}

// The same for frames the clip shows that `reel` doesn't have, from the reel's own ends.
function waysToGoOn(reel, [first, end]) {
  const last = reel.first + reel.count - 1;
  const ways = [];
  if (end - 1 > last) ways.push({ frame: last, end });
  if (first < reel.first) ways.push({ frame: reel.first, end: first });
  return ways;
}

const framesToFollow = (ways) =>
  ways.reduce((n, { frame, end }) => n + (end > frame ? end - frame - 1 : frame - end), 0);
