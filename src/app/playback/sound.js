'use strict';
// The edit's sound: each clip's, mixed. sound-queue.js puts it on the speakers.

// Applies a clip's transitions and the project's volume to a chunk of its sound,
// in place (its effects are on it already: heard-sound.js): `frames` stereo
// samples starting at timeline time t. Preview and export both use it. `state`
// lasts as long as the clip plays, for anything needing memory.
function mixClipSound(c, s, frames, t, state) {
  softenCuts(c, s, frames, t);
  applyBlendMix(c, s, frames, t, state);
  const master = dbGain(project.volume);
  // Worked out every 256 samples.
  for (let i = 0; i < frames; i += 256) {
    const g = master * transitionMix(c, t + i / AUDIO_RATE);
    for (let j = i; j < Math.min(frames, i + 256); j++) {
      s[2 * j] *= g;
      s[2 * j + 1] *= g;
    }
  }
  if (project.mono) toMono(s, frames);
}

function toMono(s, frames) {
  for (let i = 0; i < frames; i++) s[2 * i] = s[2 * i + 1] = (s[2 * i] + s[2 * i + 1]) / 2;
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

// Clip c's sound from timeline time `from`, as it is heard in the edit.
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
      if (!hasSound(c)) s.fill(0); // its track was muted since: ready to be heard again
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
