'use strict';
// Finds subjects in a frame from clicks, and follows them through the frames after or
// before it. Places are 0 to 1 across and down the video's picture.
//
// A thing to find is { points: [[x, y, kind]], base }. Kinds: 1 is on it, 0 is not, 2 and 3
// are a box's corners. `base`: the outline it had before these points, 0 to 15, if any.
// A click can also have `size` or `within` (pieceOutline in outline.js). `loose`: its base
// was cut by hand, so what is left at the cut's edge is to be tidied.
const { between } = require('./between');
const { SIZE, framesFrom, framesBack, inGroups, readAhead } = require('./frames');
const { createFinder } = require('./finder');
const { lightOf } = require('./motion');
const { toLevels, joined } = require('./outline');
const { tidy } = require('./tidy');

const STRIDE = 4; // frames from one that is always looked at to the next

const finished = ({ frame, picture, outlines }) => ({
  frame,
  picture,
  outline: toLevels(joined(outlines.map((o) => tidy(o)))),
});

function createFollower(graphs, video) {
  const { look, find, meet, findAgain } = createFinder(graphs);
  let looked = { frame: null, features: null, light: null }; // the last picture looked at for picking

  async function lookAt(frame) {
    if (looked.frame === frame) return looked;
    for await (const { picture } of framesFrom(video, frame, 1)) {
      looked = { frame, features: await look(picture), light: lightOf(picture, SIZE) };
      return looked;
    }
    throw new Error('That frame could not be read');
  }

  // The outline of each thing in a frame, 0 to 15.
  async function pick(frame, things) {
    const { features } = await lookAt(frame);
    const found = [];
    for (const thing of things) {
      const { outline } = await find(features, thing);
      found.push(toLevels(thing.points.length || thing.loose ? tidy(outline, thing.points) : outline));
    }
    return found;
  }

  // Looks for the things in one frame. A sight is { frame, picture, light, outlines }.
  async function see({ frame, picture, light }, banks) {
    const features = await look(picture);
    const outlines = [];
    for (const bank of banks) outlines.push(await findAgain(features, frame, bank));
    return { frame, picture, light, outlines };
  }

  // The sights in `frames`, which lie between the sights a and b. Where little changes from
  // a to b they are worked out, and where more does the middle one is looked at.
  async function* fill(a, frames, b, banks) {
    if (!frames.length) return;
    const ways = a.outlines.map((outline, i) => between({ ...a, outline }, { ...b, outline: b.outlines[i] }));
    const share = (frame) => (frame - a.frame) / (b.frame - a.frame);
    const sights = frames.map((f) => ({ ...f, outlines: ways.map((way) => way(share(f.frame), f.light)) }));
    if (sights.every((s) => s.outlines.every(Boolean))) {
      yield* sights;
      return;
    }
    const half = frames.length >> 1;
    const middle = await see(frames[half], banks);
    yield* fill(a, frames.slice(0, half), middle, banks);
    yield middle;
    yield* fill(middle, frames.slice(half + 1), b, banks);
  }

  // Follows the things in `frame` up to `end` (not included), or back down to `end`
  // (included) if that is before it. Gives { frame, outline, picture } for each.
  async function* follow(frame, things, end) {
    const ahead = end > frame;
    if (ahead && end - frame < 2) return;
    const { features, light } = await lookAt(frame);
    const met = [];
    for (const thing of things) met.push(await meet(features, frame, thing));
    const banks = met.map((m) => m.bank);
    let last = { frame, light, outlines: met.map((m) => m.outline) };
    const frames = ahead ? framesFrom(video, frame + 1, end - frame - 1) : framesBack(video, end, frame);
    for await (const some of inGroups(readAhead(frames, STRIDE), STRIDE)) {
      const lit = some.map((f) => ({ ...f, light: lightOf(f.picture, SIZE) }));
      const next = await see(lit.pop(), banks);
      for await (const sight of fill(last, lit, next, banks)) yield finished(sight);
      yield finished(next);
      last = next;
    }
  }

  return { pick, follow, on: graphs.on };
}

module.exports = { createFollower };
