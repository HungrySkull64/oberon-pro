'use strict';
// How loud each strip of the mixer is, noted as the sound is mixed and looked up when it
// is heard, half a second later. No page elements here (test/mixer.test.js).

const LEVEL_STEP = 480; // sample frames (10 ms) that share one number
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
  ears: null, // the engine's, listening to the whole mix
  next: null, // the time that the piece heard next should start at

  edit: null, // which edit `powers` were heard of

  // Playing starts. What was heard of the edit before still counts if it is the same.
  begin() {
    this.peaks.clear();
    this.next = null;
    if (!this.edit || !this.edit()) this.powers = [];
    this.edit = sameEdit();
  },

  // Called by the desk with each piece `s` that strip `id` gives, for timeline time t.
  piece(id, s, t) {
    if (!this.peaks.has(id)) this.peaks.set(id, new Float32Array(2 * LEVEL_KEPT));
    const kept = this.peaks.get(id);
    const first = Math.round(t * AUDIO_RATE);
    for (let i = 0; i < s.length;) {
      const step = Math.floor((first + i / 2) / LEVEL_STEP);
      const end = Math.min(s.length, 2 * ((step + 1) * LEVEL_STEP - first));
      const at = 2 * (step % LEVEL_KEPT);
      const fresh = (first + i / 2) % LEVEL_STEP === 0;
      let [l, r] = fresh ? [0, 0] : [kept[at], kept[at + 1]];
      for (; i < end; i += 2) {
        l = Math.max(l, Math.abs(s[i]));
        r = Math.max(r, Math.abs(s[i + 1]));
      }
      kept[at] = l;
      kept[at + 1] = r;
    }
    if (id === MIX) this.hear(s, t);
  },

  // The filters need sound without gaps: they start over where it jumps.
  hear(s, t) {
    if (this.next === null || Math.abs(this.next - t) > 1e-4) this.ears = window.oberon.openEars(false);
    let at = Math.round((t - this.ears.waiting() / AUDIO_RATE) / LOUD_STEP);
    for (const power of this.ears.hear(s)) this.powers[at++] = power;
    this.next = t + s.length / 2 / AUDIO_RATE;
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
