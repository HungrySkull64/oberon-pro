'use strict';
// Where the subject is, seen a few times a second: enough to point a camera at it, and many
// times faster than following its outline through every frame (follower.js). Without being
// told what the subject is it finds one by itself (guess.js), again in each shot.
//
// A look is { frame, picture, box }: `box` is where the subject is (boxOf), 0 to 1 over the
// picture, or null if it isn't there. { frame, cut: true } says that a shot starts there.
const { framesFrom, framesBack, readAhead, SIZE } = require('./frames');
const { createFinder } = require('./finder');
const { cuesOf, guess } = require('./guess');
const { colorsOf, cutFinder } = require('./cuts');
const { newMemory } = require('./memory');
const { lightOf } = require('./motion');
const { SIDE, joined, toLevels } = require('./outline');
const { tidy } = require('./tidy');

const LOOKS = 3; // a second
const GONE = 3; // looks without the subject before finding another
const AHEAD = 4; // frames read while the model works

const strideOf = ([num, den]) => Math.max(1, Math.round(num / den / LOOKS));

// [left, top, right, bottom, middle]: the middle is that of its area across, as an arm
// stretched out moves the middle of the box, but hardly the person.
function boxOf(outline) {
  let [left, top, right, bottom, n, sum] = [SIDE, SIDE, 0, 0, 0, 0];
  for (let i = 0; i < outline.length; i++) {
    if (outline[i] <= 0) continue;
    const [x, y] = [i % SIDE, Math.floor(i / SIDE)];
    [left, top] = [Math.min(left, x), Math.min(top, y)];
    [right, bottom] = [Math.max(right, x + 1), Math.max(bottom, y + 1)];
    [n, sum] = [n + 1, sum + x + 0.5];
  }
  return n ? [left, top, right, bottom, sum / n].map((v) => Math.round((v / SIDE) * 1e4) / 1e4) : null;
}

// What the model is asked, about pictures that were noticed(). Looks are `stride` frames apart.
function createSight(graphs, stride) {
  const { look, allAt, meet, findAgain } = createFinder(graphs);
  // The memory counts in looks: it goes by how long ago something was seen.
  const turn = (frame) => Math.round(frame / stride);
  const noticed = async ({ frame, picture }) => ({
    ...{ frame, picture, light: lightOf(picture, SIZE), features: await look(picture) },
  });

  // The box around all the things with these memories.
  async function boxAgain({ features, frame }, banks) {
    const outlines = [];
    for (const bank of banks) outlines.push(await findAgain(features, turn(frame), bank));
    return boxOf(tidy(joined(outlines)));
  }

  // The memory and box of what the picture is about, or null. `before`: a look before it, if
  // there is one, to see what moves.
  async function findSubject(now, before) {
    const found = await guess((place) => allAt(now.features, place), cuesOf(now.light, before?.light));
    if (!found) return null;
    const { bank } = await meet(now.features, turn(now.frame), { points: [], base: toLevels(found.outline) });
    return { bank, box: boxOf(found.outline) };
  }

  // Things picked in a picture, with their memories.
  async function meetAll({ features, frame }, things) {
    const met = [];
    for (const thing of things) met.push(await meet(features, turn(frame), thing));
    return { banks: met.map((m) => m.bank), box: boxOf(tidy(joined(met.map((m) => m.outline)))) };
  }

  return { noticed, boxAgain, findSubject, meetAll };
}

// Watches one shot, finding its subject by itself. Give next() each picture to look at,
// and end() the last of the shot when it is over; both give looks. The subject is found in
// the second picture, as that shows what moves, and the first is held until then.
function watchShot({ noticed, boxAgain, findSubject }) {
  const seen = ({ frame, picture }, box) => ({ frame, picture, box });
  let bank = null;
  let main = null; // the shot's first subject as it was first seen
  let last = null;
  let held = null;
  let gone = 0;
  async function start(now) {
    let found = await findSubject(now, last);
    let first = held && held !== now ? await lookBack(found) : null;
    // What only comes along in the second picture may pass in front of what the shot is about.
    const there = held && held !== now && !first && (await findSubject(held, now));
    if (there) {
      first = there.box;
      found = { bank: there.bank, box: await boxAgain(now, [there.bank]) };
    }
    if (found) ({ bank } = found);
    main ||= found?.bank.picked;
    gone = 0;
    const looks = [seen(now, found?.box ?? null)];
    if (held && held !== now) looks.unshift(seen(held, first));
    held = null;
    return looks;
  }
  const lookBack = (found) => found && boxAgain(held, [found.bank]);
  async function next(frame) {
    const now = await noticed(frame);
    const before = last;
    if (!before) {
      held = last = now;
      return [];
    }
    let box = bank && (await boxAgain(now, [bank]));
    if (main && (!box || bank.picked !== main)) {
      // Back from behind something? What was seen since may be what was in front of it.
      const fresh = newMemory(main);
      const back = await boxAgain(now, [fresh]);
      if (back) [bank, box] = [fresh, back];
    }
    gone = box ? 0 : gone + 1;
    const looks = !bank || gone >= GONE ? await start(now) : [seen(now, box)];
    last = now;
    return looks;
  }
  async function end(frame) {
    if (frame.frame !== last.frame) return next(frame);
    return held ? start(held) : [];
  }
  return { next, end };
}

// `stride`: frames from one look to the next.
function createWatcher(graphs, video, stride = strideOf(video.rate)) {
  const sight = createSight(graphs, stride);

  // Watches frames `first` to `end` (not included) and gives looks.
  async function* watch(first, end) {
    const isCut = cutFinder();
    let shot = watchShot(sight);
    let from = first; // where the shot starts
    let last = null;
    for await (const frame of readAhead(framesFrom(video, first, end - first), AHEAD)) {
      const cut = isCut(colorsOf(frame.picture, SIZE));
      if (cut) {
        yield* await shot.end(last);
        shot = watchShot(sight);
        from = frame.frame;
        yield { frame: from, cut: true };
      }
      if ((frame.frame - from) % stride === 0) yield* await shot.next(frame);
      last = frame;
    }
    if (last) yield* await shot.end(last);
  }

  // Watches things that were picked in `frame`, up to `end` (not included) and back down to
  // `first`, which must be one shot.
  async function* watchThings(frame, things, first, end) {
    let now = null;
    for await (const f of framesFrom(video, frame, 1)) now = await sight.noticed(f);
    if (!now) throw new Error('That frame could not be read');
    const { banks, box } = await sight.meetAll(now, things);
    yield { frame, picture: now.picture, box };
    const ahead = end - frame > 1 ? framesFrom(video, frame + 1, end - frame - 1) : null;
    for (const frames of [ahead, framesBack(video, first, frame)].filter(Boolean)) {
      const fresh = banks.map((bank) => newMemory(bank.picked));
      for await (const f of readAhead(frames, AHEAD))
        if ((f.frame - frame) % stride === 0 || f.frame === first || f.frame === end - 1)
          yield { ...f, box: await sight.boxAgain(await sight.noticed(f), fresh) };
    }
  }

  return { watch, watchThings };
}

module.exports = { boxOf, createWatcher, strideOf };
