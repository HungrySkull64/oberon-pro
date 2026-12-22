'use strict';
// The sound of a sequence that is placed in another: its clips mixed the way the
// edit's are, handed out piece by piece as the engine's player does. No page
// elements here (test/sequence-sound.test.js).
function sequenceSound(m) {
  const voices = new Map(); // clip id -> see openVoice
  let from = 0; // sequence time where it started
  let at = 0; // sample frames given out since
  let end = 0;

  const stop = () => {
    for (const v of voices.values()) v.player.stop();
    voices.clear();
  };
  // Opens the clips heard before frame `until`, or soon after.
  const openVoices = (until) => {
    const [a, b] = [at, until].map((n) => from + n / AUDIO_RATE);
    for (const c of tl.clips) {
      if (voices.has(c.id) || !hasSound(c) || visibleTo(c) <= a || visibleFrom(c) >= b + PREROLL) continue;
      voices.set(c.id, sequenceVoice(c, from, a));
    }
  };
  // The next `frames`, or nothing yet if a clip's sound isn't decoded that far.
  const mix = (frames) => {
    const until = at + frames;
    openVoices(until);
    const heard = [...voices.values()].filter((v) => v.at < until);
    const ready = heard.map((v) => readVoice(v, until)); // all of them, so they decode side by side
    if (!ready.every(Boolean)) return new Float32Array(0);
    const out = new Float32Array(2 * frames);
    for (const v of heard) addVoice(v, out, at, from);
    at = until;
    for (const [id, v] of voices) {
      if (v.at < v.end) continue;
      v.player.stop();
      voices.delete(id);
    }
    return out;
  };
  return {
    stop,
    start(t) {
      stop();
      from = t;
      at = 0;
      end = Math.max(0, Math.round((m.info.duration - t) * AUDIO_RATE));
    },
    read(most) {
      const frames = Math.min(most >> 1, end - at);
      return frames > 0 ? inSequence(m, () => mix(frames)) : new Float32Array(0);
    },
    ended: () => at >= end,
  };
}

// One clip's sound from sequence time t on. at, end: sample frames since `from`.
function sequenceVoice(c, from, t) {
  const start = soundStart(c, t);
  const frame = (time) => Math.round((time - from) * AUDIO_RATE);
  return {
    ...{ c, player: openHeardSound(c, start), state: {} },
    ...{ at: frame(start), end: frame(visibleTo(c)), kept: new Float32Array(0) },
  };
}

// Reads on until there is sound up to frame `until`, or no more. False: not yet.
function readVoice(v, until) {
  const need = 2 * (Math.min(until, v.end) - v.at);
  while (v.kept.length < need) {
    const s = v.player.readAudio(AUDIO_RATE / 4);
    if (!s.length) {
      if (!v.player.ended()) return false;
      v.end = v.at + v.kept.length / 2; // the file's sound ends before the clip does
      return true;
    }
    const all = new Float32Array(v.kept.length + s.length);
    all.set(v.kept);
    all.set(s, v.kept.length);
    v.kept = all;
  }
  return true;
}

// Adds what voice v has for `out`, which starts at frame `base`.
function addVoice(v, out, base, from) {
  const frames = Math.min(base + out.length / 2, v.end) - v.at;
  if (frames <= 0) return;
  const s = v.kept.slice(0, 2 * frames);
  mixClipSound(v.c, s, frames, from + v.at / AUDIO_RATE, v.state);
  const off = 2 * (v.at - base);
  for (let i = 0; i < s.length; i++) out[off + i] += s[i];
  v.kept = v.kept.subarray(2 * frames);
  v.at += frames;
}
