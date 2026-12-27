'use strict';
// The parts of the engine that remember sound from piece to piece, as plain objects: the
// page can only be given those. The tests of the page's scripts use them too.

const soundEngine = (engine, ffmpeg) => ({
  // Sound effects (engine/core/src/sound/).
  openEffects: () => {
    const chain = new engine.EffectChain();
    return { run: (s, steps) => chain.run(s, steps) };
  },
  // Mixes the edit on a thread of its own (engine/core/src/mix/), and can go back `keep` pieces.
  openMixer: (keep) => {
    const mixer = new engine.SoundMixer(ffmpeg, keep);
    return {
      order: (pages) => mixer.order(pages),
      take: () => mixer.take(),
      back: (number) => mixer.back(number),
      hurry: (on) => mixer.hurry(on),
      waitingFor: () => mixer.waitingFor(),
      stop: () => mixer.stop(),
    };
  },
  // Hears how loud 48 kHz stereo sound is, a piece at a time (sound/loudness.rs).
  openEars: (withPeak) => {
    const ears = new engine.Ears(withPeak);
    return { hear: (s) => ears.hear(s), waiting: () => ears.waiting(), peak: () => ears.peak() };
  },
});

module.exports = { soundEngine };
