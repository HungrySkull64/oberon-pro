'use strict';
// Finds subjects in a frame from clicks, and follows them through the frames after or
// before it. Places are 0 to 1 across and down the video's picture.
//
// A thing to find is { points: [[x, y, kind]], base }. Kinds: 1 is on it, 0 is not, 2 and 3
// are a box's corners. `base`: the outline it had before these points, 0 to 15, if any.
const { framesFrom, framesBack } = require('./frames');
const { createFinder } = require('./finder');
const { toLevels, joined } = require('./outline');

function createFollower(graphs, video) {
  const { look, find, meet, findAgain } = createFinder(graphs);
  let looked = { frame: null, features: null }; // the last picture looked at for picking

  async function lookAt(frame) {
    if (looked.frame === frame) return looked.features;
    for await (const { picture } of framesFrom(video, frame, 1)) {
      looked = { frame, features: await look(picture) };
      return looked.features;
    }
    throw new Error('That frame could not be read');
  }

  // The outline of each thing in a frame, 0 to 15.
  async function pick(frame, things) {
    const features = await lookAt(frame);
    const found = [];
    for (const thing of things) found.push(toLevels((await find(features, thing)).outline));
    return found;
  }

  // Follows the things in `frame` up to `end` (not included), or back down to `end`
  // (included) if that is before it. Gives { frame, outline, picture } for each.
  async function* follow(frame, things, end) {
    const ahead = end > frame;
    if (ahead && end - frame < 2) return;
    const start = await lookAt(frame);
    const banks = [];
    for (const thing of things) banks.push(await meet(start, frame, thing));
    const frames = ahead ? framesFrom(video, frame + 1, end - frame - 1) : framesBack(video, end, frame);
    for await (const next of frames) {
      const features = await look(next.picture);
      const found = [];
      for (const bank of banks) found.push(await findAgain(features, next.frame, bank));
      yield { ...next, outline: toLevels(joined(found)) };
    }
  }

  return { pick, follow, on: graphs.on };
}

module.exports = { createFollower };
