'use strict';
// The parts of the engine that remember sound from piece to piece, as plain objects: the
// page can only be given those. The tests of the page's scripts use them too.

const soundEngine = (engine) => ({
  // Sound effects (engine/core/src/sound/). mark() gives the way back to this moment.
  openEffects: () => {
    const chain = new engine.EffectChain();
    return {
      run: (s, steps) => chain.run(s, steps),
      mark: () => {
        const mark = chain.mark();
        return () => chain.back(mark);
      },
    };
  },
  // Hears how loud 48 kHz stereo sound is, a piece at a time (sound/loudness.rs).
  openEars: (withPeak) => {
    const ears = new engine.Ears(withPeak);
    return { hear: (s) => ears.hear(s), waiting: () => ears.waiting(), peak: () => ears.peak() };
  },
});

module.exports = { soundEngine };
