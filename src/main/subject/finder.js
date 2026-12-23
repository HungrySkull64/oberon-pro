'use strict';
// The model's questions about one picture: what is in it, where a thing is that was
// pointed at, and where a thing is that was seen before (memory.js).
const { SIZE } = require('./frames');
const { newMemory, remember, recall, SLOTS, POINTERS, POINTER, TOKENS } = require('./memory');
const { SIDE, fromLevels, bestOutline, pieceOutline } = require('./outline');

const NOWHERE = -1; // the kind of a point that isn't one

function createFinder({ run, tensor }) {
  const look = (picture) => run('look', { picture: tensor(new Uint8Array(picture), [1, SIZE, SIZE, 3], 'uint8') });

  // One thing's outline and pointer, from its points.
  async function find(features, { points, base, size, within }) {
    const given = points.length ? points : [[0, 0, NOWHERE]];
    const places = given.flatMap(([x, y]) => [x * SIZE, y * SIZE]);
    const kinds = given.map((p) => p[2]);
    const start = base ? fromLevels(base) : new Float32Array(SIDE * SIDE);
    const answer = await run('pick', {
      ...features,
      points: tensor(Float32Array.from(places), [1, given.length, 2]),
      labels: tensor(Float32Array.from(kinds), [1, given.length]),
      outline: tensor(start, [1, 1, SIDE, SIDE]),
      has_outline: tensor(Float32Array.of(base ? 1 : 0), [1]),
    });
    const [outlines, good] = [answer.outlines.data, answer.good.data];
    const { i, outline } =
      size !== undefined || within
        ? pieceOutline(outlines, good, { size, within })
        : bestOutline(outlines, good, base ? 2 : points.length);
    const pointer = answer.pointers.data.slice(i * POINTER, (i + 1) * POINTER);
    return { outline: points.length ? outline.slice() : start, pointer };
  }

  // Everything the model finds at one place, [x, y]: { outlines, good }.
  async function allAt(features, [x, y]) {
    const { outlines, good } = await run('pick', {
      ...features,
      points: tensor(Float32Array.of(x * SIZE, y * SIZE), [1, 1, 2]),
      labels: tensor(Float32Array.of(1), [1, 1]),
      outline: tensor(new Float32Array(SIDE * SIDE), [1, 1, SIDE, SIDE]),
      has_outline: tensor(Float32Array.of(0), [1]),
    });
    return { outlines: outlines.data, good: good.data };
  }

  // The outline and the memory of a thing after seeing it in one frame.
  async function meet(features, frame, thing) {
    const { outline, pointer } = await find(features, thing);
    const { memory } = await run('remember', {
      coarse: features.coarse,
      outline: tensor(outline, [1, 1, SIDE, SIDE]),
    });
    return { outline, bank: newMemory([{ frame, memory: memory.data, pointer }]) };
  }

  // The outline of a remembered thing in another frame, which its memory then has too.
  async function findAgain(features, frame, bank) {
    const m = recall(bank, frame);
    const { outline, memory, pointer } = await run('follow', {
      ...features,
      memories: tensor(m.memories, [1, SLOTS, TOKENS / 64, 64]),
      ages: tensor(m.ages, [SLOTS], 'int64'),
      used: tensor(m.used, [SLOTS]),
      pointers: tensor(m.pointers, [1, POINTERS, POINTER]),
      pointers_used: tensor(m.pointersUsed, [POINTERS]),
    });
    remember(bank, { frame, memory: memory.data, pointer: pointer.data });
    return outline.data.slice();
  }

  return { look, find, allAt, meet, findAgain };
}

module.exports = { createFinder };
