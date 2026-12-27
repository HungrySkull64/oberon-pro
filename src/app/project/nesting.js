'use strict';
// Sequences placed in each other, as a project file has them: what could never be played is
// taken out. No page elements here (test/project-sequences.test.js).
const MOST_DEEP = 32; // sequences inside each other
const MOST_PLACED = 1e5; // clips to play in all, counting those of a placed sequence every time

// A sequence that has itself inside, however deep, would never end.
function dropLoops(sequences) {
  for (const s of sequences) s.work.clips = s.work.clips.filter((c) => !isSequence(c.m) || !holds(c.m, s));
}

// A few sequences that each have the next one twice are soon more than any computer can play.
function dropTooDeep(sequences) {
  const sizes = new Map();
  const sizeOf = (s) => {
    if (!sizes.has(s)) sizes.set(s, trim(s));
    return sizes.get(s);
  };
  const trim = (s) => {
    const size = { deep: 1, placed: 0 };
    s.work.clips = s.work.clips.filter((c) => {
      const inner = isSequence(c.m) ? sizeOf(c.m) : { deep: 0, placed: 0 };
      if (inner.deep >= MOST_DEEP || size.placed + inner.placed >= MOST_PLACED) return false;
      size.deep = Math.max(size.deep, inner.deep + 1);
      size.placed += inner.placed + 1;
      return true;
    });
    return size;
  };
  sequences.forEach(sizeOf);
}
