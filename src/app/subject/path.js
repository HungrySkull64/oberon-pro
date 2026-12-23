'use strict';
// Where a subject is in every frame it was followed through, worked out from its outlines
// (reel.js), for what goes along with it. No page elements here (test/subject-path.test.js).
//
// A path is a list with a place for each frame of the reel, from reel.first on:
// { x, y, size, box }, all 0 to 1 over the video's picture. x, y is the middle of what the
// outline covers, which is steadier than the middle of the box around it when an arm goes
// up. `size` is the side of a square that covers as much, and `box` [left, top, right,
// bottom].

const PLACE_LEAST = 6; // cells: fewer are crumbs, not the subject

// The place of one outline, or null if nothing is in it.
function placeOf(outline) {
  const side = Math.sqrt(outline.length);
  let [cells, across, down] = [0, 0, 0];
  let [left, top, right, bottom] = [side, side, 0, 0];
  for (let i = 0; i < outline.length; i++) {
    if (outline[i] <= EDGE_LEVEL) continue;
    const x = i % side;
    const y = (i - x) / side;
    cells++;
    across += x + 0.5;
    down += y + 0.5;
    if (x < left) left = x;
    if (x >= right) right = x + 1;
    if (y < top) top = y;
    bottom = y + 1;
  }
  if (cells < PLACE_LEAST) return null;
  return {
    x: across / cells / side,
    y: down / cells / side,
    size: Math.sqrt(cells) / side,
    box: [left, top, right, bottom].map((v) => v / side),
  };
}

// The place `share` of the way from a to b.
function placeBetween(a, b, share) {
  const mix = (from, to) => from + (to - from) * share;
  return {
    x: mix(a.x, b.x),
    y: mix(a.y, b.y),
    size: mix(a.size, b.size),
    box: a.box.map((v, i) => mix(v, b.box[i])),
  };
}

// The path with places for the frames where the subject was hidden (null): on the way from
// where it went to where it came back. Empty if it was never seen.
function filledPath(places) {
  const seen = places.flatMap((place, i) => (place ? [i] : []));
  if (!seen.length) return [];
  let next = 0; // of `seen`: the first at or after the frame
  return places.map((place, i) => {
    while (next < seen.length && seen[next] < i) next++;
    if (place) return place;
    const [before, after] = [seen[next - 1] ?? seen[next], seen[next] ?? seen[next - 1]];
    const share = after > before ? (i - before) / (after - before) : 0;
    return placeBetween(places[before], places[after], share);
  });
}

// The place at frame i of a path, evened out over up to `reach` frames on both sides. Near
// the ends it is fewer, but as many on each side, so that it isn't pulled inwards.
function steadyPlace(path, i, reach) {
  const most = Math.min(Math.round(reach), i, path.length - 1 - i);
  const sum = { x: 0, y: 0, size: 0, box: [0, 0, 0, 0] };
  let weights = 0;
  for (let by = -most; by <= most; by++) {
    const weight = most + 1 - Math.abs(by);
    const place = path[i + by];
    weights += weight;
    for (const key of ['x', 'y', 'size']) sum[key] += place[key] * weight;
    for (let k = 0; k < 4; k++) sum.box[k] += place.box[k] * weight;
  }
  const { x, y, size, box } = sum;
  return { x: x / weights, y: y / weights, size: size / weights, box: box.map((v) => v / weights) };
}
