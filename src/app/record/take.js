'use strict';
// Recording onto the timeline: when a take runs, which of the microphone's sound
// belongs to it, and where a voice lands (film.js has the pictures). No page elements here
// (test/record.test.js); bar.js has the buttons.

// stage: null, 'off' (the bar is open, nothing is on yet), 'ready' (what was picked is on), 'count' (3, 2, 1), 'on' or 'saving'
const recorder = { stage: null, from: 0 };
const isRecording = () => recorder.stage === 'count' || recorder.stage === 'on';

// Keeps what was said from AudioContext time `start` on. Until that is known,
// pieces wait. `write` gets the samples to keep, in order.
function soundTake(write) {
  let start = null;
  let waiting = [];
  let samples = 0;
  const keep = ({ at, s }) => {
    const skip = samples ? 0 : Math.max(0, Math.round((start - at) * AUDIO_RATE));
    if (skip >= s.length) return;
    // Began late (the computer was busy): silence, so the rest stays in place.
    const gap = samples ? 0 : Math.max(0, Math.round((at - start) * AUDIO_RATE));
    if (gap) write(new Float32Array(gap));
    write(s.subarray(skip));
    samples += gap + s.length - skip;
  };
  return {
    add(piece) {
      if (start === null) waiting.push(piece);
      else keep(piece);
    },
    begin(at) {
      start = at;
      waiting.forEach(keep);
      waiting = [];
    },
    seconds: () => samples / AUDIO_RATE,
  };
}

// The audio track a take from t to `to` goes on: one with nothing there, one named
// Voice first; undefined if there is none.
function voiceTrack(t, to = Infinity) {
  const free = tracksOf('audio').filter(
    (tr) =>
      !tr.lock && !tr.mute && !tl.clips.some((c) => c.track === tr.id && c.start < to - 1e-6 && clipEnd(c) > t + 1e-6),
  );
  return (free.find((tr) => tr.name === 'Voice') || free[0])?.id;
}

// The same, on a new track named Voice if none is free; null when there is no room for one.
function soundTrackForTake(t, to) {
  const free = voiceTrack(t, to);
  if (free || !addTrack('audio')) return free ?? null;
  const added = tracksOf('audio').at(-1);
  added.name = 'Voice';
  return added.id;
}

// Puts a finished voice on the timeline as one undo step.
function placeVoice(m, t) {
  const before = snapshot();
  const track = soundTrackForTake(t, t + mediaLength(m));
  if (!track) return null;
  commit(before);
  return addClip(m, track, t, null, null, true);
}
