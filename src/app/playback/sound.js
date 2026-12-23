'use strict';
// One clip's sound as it is in the edit, for mixer/desk.js to add up.

// Applies a clip's transitions to a chunk of its sound, in place (its effects are on it
// already: heard-sound.js): `frames` stereo samples starting at timeline time t. `state`
// lasts as long as the clip plays, for anything needing memory.
function mixClipSound(c, s, frames, t, state) {
  softenCuts(c, s, frames, t);
  applyBlendMix(c, s, frames, t, state);
  // Worked out every 256 samples.
  for (let i = 0; i < frames; i += 256) {
    const g = transitionMix(c, t + i / AUDIO_RATE);
    for (let j = i; j < Math.min(frames, i + 256); j++) {
      s[2 * j] *= g;
      s[2 * j + 1] *= g;
    }
  }
}

// Takes the click out of bare cuts (softCut). Only a few samples need looking at.
function softenCuts(c, s, frames, t) {
  const near = Math.ceil(CUT_SOFTNESS * AUDIO_RATE);
  for (const edge of [c.start, clipEnd(c)]) {
    const at = Math.round((edge - t) * AUDIO_RATE);
    for (let i = Math.max(0, at - near); i < Math.min(frames, at + near); i++) {
      const g = softCut(c, t + i / AUDIO_RATE);
      s[2 * i] *= g;
      s[2 * i + 1] *= g;
    }
  }
}

// Clip c's sound from timeline time `from`, before its track's fader and effects.
function mixedSound(c, from) {
  const player = openHeardSound(c, from);
  const end = Math.ceil((visibleTo(c) - from) * AUDIO_RATE);
  let state = {};
  let at = 0; // sample frames read
  return {
    ...player,
    readAudio(most) {
      const s = player.readAudio(most);
      const frames = Math.max(0, Math.min(s.length / 2, end - at));
      if (frames) mixClipSound(c, s, frames, from + at / AUDIO_RATE, state);
      at += s.length / 2;
      return s;
    },
    mark() {
      const back = player.mark();
      const [before, n] = [structuredClone(state), at];
      return () => {
        back();
        state = before;
        at = n;
      };
    },
  };
}
