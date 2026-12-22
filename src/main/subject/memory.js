'use strict';
// What the subject model remembers of a subject while following it: the frames where it
// was picked, and the latest ones it was followed through. Only sums here
// (test/subject.test.js); follower.js runs the model.

const SLOTS = 7; // frames the model looks back at
const TOKENS = 512 * 64; // numbers per frame
const POINTERS = 16;
const POINTER = 256;
const PICKED_AGE = SLOTS - 1; // stands for "picked by hand", whenever that was
const MOST_PICKED = 3;

// A memory is { frame, memory, pointer }.
function newMemory(picked) {
  return { picked, recent: [] }; // recent: the latest first
}

function remember(bank, one) {
  bank.recent.unshift(one);
  if (bank.recent.length >= POINTERS) bank.recent.length = POINTERS - 1;
  // Only the newest few are looked at whole.
  for (const old of bank.recent.slice(SLOTS - 1)) old.memory = null;
}

// What the model gets for `frame`: the nearest picked frames and then the latest ones.
function recall(bank, frame) {
  const far = (m) => Math.abs(m.frame - frame);
  const picked = [...bank.picked].sort((a, b) => far(a) - far(b)).slice(0, MOST_PICKED);
  const near = bank.recent.filter((m) => m.memory && far(m) < SLOTS).sort((a, b) => far(a) - far(b));
  const recent = near.slice(0, SLOTS - picked.length);
  const seen = [...picked.map((m) => [m, PICKED_AGE]), ...recent.map((m) => [m, far(m) - 1])];
  const out = {
    memories: new Float32Array(SLOTS * TOKENS),
    ages: new BigInt64Array(SLOTS),
    used: new Float32Array(SLOTS),
    pointers: new Float32Array(POINTERS * POINTER),
    pointersUsed: new Float32Array(POINTERS),
  };
  seen.forEach(([m, age], i) => {
    out.memories.set(m.memory, i * TOKENS);
    out.ages[i] = BigInt(age);
    out.used[i] = 1;
  });
  [...picked, ...bank.recent].slice(0, POINTERS).forEach((m, i) => {
    out.pointers.set(m.pointer, i * POINTER);
    out.pointersUsed[i] = 1;
  });
  return out;
}

module.exports = { SLOTS, TOKENS, POINTERS, POINTER, newMemory, remember, recall };
