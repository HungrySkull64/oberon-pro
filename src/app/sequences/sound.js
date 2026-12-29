'use strict';
// The sound of a sequence that is placed in another: mixed the way the edit's is
// (mixer/desk.js), and handed out piece by piece as the engine's player does. No page
// elements here (test/sequences.test.js).
function sequenceSound(m) {
  let edit = null;
  let left = 0; // sample frames until its end

  const stop = () => {
    edit?.stop();
    edit = null;
  };
  return {
    stop,
    start(t) {
      stop();
      edit = inSequence(m, () => mixedEdit(t, { trouble: () => lookForGone() }));
      left = Math.max(0, Math.round((m.info.duration - t) * AUDIO_RATE));
    },
    // Nothing yet if a clip's sound isn't decoded that far.
    read(most) {
      const want = 2 * Math.min(most >> 1, left);
      if (!want || !edit) return NO_SOUND;
      const s = inSequence(m, () => edit.readAudio(want)).subarray(0, want);
      left -= s.length / 2;
      return s;
    },
    ended: () => left <= 0,
  };
}
