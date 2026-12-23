'use strict';
// A clip's sound with its effects on, in step with the timeline. Some effects need
// to hear a little ahead (`delay`, in samples), so this reads that much further on
// and leaves out the empty start; at the end it plays out what they still hold.

// Reads clip c from timeline time `from`, as the engine's players do: readAudio,
// ended, stop and mark (recall.js).
function openHeardSound(c, from) {
  const player = openSound(c, from);
  let state = {}; // what the effects remember
  let taken = 0; // sample frames read from the clip
  let delay = 0; // of the effects, last time
  let skip = 0; // frames still to leave out
  let rest = null; // frames still to come once the clip's sound is over

  // Turning an effect on or off while it plays moves the sound by its delay.
  const followDelay = (now) => {
    skip += now - delay;
    delay = now;
  };
  const next = (most) => {
    const s = player.readAudio(most);
    if (s.length || !player.ended()) return s;
    rest ??= delay;
    const tail = new Float32Array(2 * Math.min(rest, most >> 1));
    rest -= tail.length / 2;
    return tail;
  };
  return {
    readAudio(most) {
      for (;;) {
        let s = next(most);
        if (!s.length) return s;
        const frames = s.length / 2;
        const effects = clipEffects(c, 'audio');
        followDelay(soundDelay(effects));
        applySoundEffects(effects, s, frames, soundTime(c, from + taken / AUDIO_RATE), state);
        taken += frames;
        if (skip < 0) s = afterSilence(s, -skip);
        else if (skip > 0) s = s.subarray(2 * Math.min(skip, frames));
        skip = skip < 0 ? 0 : Math.max(0, skip - frames);
        if (s.length) return s;
      }
    },
    ended: () => player.ended() && rest === 0,
    stop: () => player.stop(),
    mark() {
      const back = player.mark();
      const [before, ...was] = [structuredClone(state), taken, delay, skip, rest];
      return () => {
        back();
        state = before;
        [taken, delay, skip, rest] = was;
      };
    },
  };
}

function afterSilence(s, frames) {
  const out = new Float32Array(s.length + 2 * frames);
  out.set(s, 2 * frames);
  return out;
}
