'use strict';
// The engine's sums on what projects have packed as text. The tests of the page's scripts
// use this too.

const bytesOf = (text) => Buffer.from(text || '', 'base64');

const packedEngine = (engine) => ({
  // The outlines of a followed subject (engine/core/src/outlines/).
  outlines: {
    // The levels of every outline in a part, one after another, or null if it is damaged.
    read: (part) => engine.readOutlines(bytesOf(part)),
    // The part with new outlines at `places` in it. `old`: { part, from, to }, what was there.
    write: ({ part, from, to }, places, levels) =>
      Buffer.from(engine.writeOutlines(part ? bytesOf(part) : null, from, to, places, levels)).toString('base64'),
    // Where the subject is in `count` frames from frame `skip` of these parts on.
    path: (parts, skip, count) => engine.subjectPath(parts.map(bytesOf), skip, count),
  },
  // A look file (engine/core/src/look.rs) as { id, size, text }.
  readLook: async (bytes) => {
    const { id, size, colors } = await engine.readLook(bytes);
    return { id, size, text: Buffer.from(colors).toString('base64') };
  },
});

module.exports = { packedEngine };
