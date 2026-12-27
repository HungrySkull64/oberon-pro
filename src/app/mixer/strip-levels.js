'use strict';
// How loud each strip of the mixer is, noted as the sound is mixed and looked up when it
// is heard, half a second later. No page elements here (test/mixer.test.js).

const LEVEL_STEP = 480; // sample frames (10 ms) that share one number, as in the engine's desk.rs
const LEVEL_KEPT = 2048; // numbers kept for each side: 20 seconds

// Notes the edit as it is now. What it gives says whether it still is, by the last undo
// step; every sequence has a list of its own.
function sameEdit() {
  const { undo } = tl;
  const last = undo.at(-1);
  return () => tl.undo === undo && undo.at(-1) === last;
}

const stripMeters = {
  peaks: new Map(), // strip id -> left and right by turns, going round
  powers: [], // of the whole mix, for its loudness: one for each LOUD_STEP of the edit
  edit: null, // which edit `powers` were heard of

  // Playing starts. What was heard of the edit before still counts if it is the same.
  begin() {
    this.peaks.clear();
    if (!this.edit || !this.edit()) this.powers = [];
    this.edit = sameEdit();
  },

  // The desk gives the peaks of a piece of strip `id` that starts at timeline time t: left and
  // right by turns, for each LEVEL_STEP.
  peaksOf(id, peaks, t) {
    if (!this.peaks.has(id)) this.peaks.set(id, new Float32Array(2 * LEVEL_KEPT));
    const kept = this.peaks.get(id);
    const first = Math.round((t * AUDIO_RATE) / LEVEL_STEP);
    for (let i = 0; i < peaks.length; i++) kept[(2 * first + i) % kept.length] = peaks[i];
  },

  // And the power of every LOUD_STEP of the whole mix, from t on.
  hear(powers, t) {
    const first = Math.max(0, Math.round(t / LOUD_STEP));
    powers.forEach((power, i) => (this.powers[first + i] = power));
  },

  // The loudest moment of strip `id` in the `seconds` before timeline time t: [left, right].
  peak(id, t, seconds) {
    const kept = this.peaks.get(id);
    if (!kept) return [0, 0];
    const last = Math.floor((t * AUDIO_RATE) / LEVEL_STEP);
    const most = [0, 0];
    for (let step = Math.max(0, last - Math.ceil((seconds * AUDIO_RATE) / LEVEL_STEP)); step <= last; step++)
      for (const ch of [0, 1]) most[ch] = Math.max(most[ch], kept[2 * (step % LEVEL_KEPT) + ch]);
    return most;
  },
};
