'use strict';
// Voices: sounds that are added up at their own places in time. Each is read ahead into
// `kept` until there is enough for the piece being mixed. No page elements here
// (test/mixer.test.js).

const NO_SOUND = new Float32Array(0);
const spliced = (a, b) => {
  const all = new Float32Array(a.length + b.length);
  all.set(a);
  all.set(b, a.length);
  return all;
};

// `sound`: what to read. at, end: the next sample frame it gives, and its last.
function newVoice(sound, at, end = Infinity) {
  // owed: samples that came too late, and are skipped once they do.
  const v = { sound, at, end, kept: NO_SOUND, owed: 0 };
  v.born = markVoice(v);
  return v;
}

function markVoice(v) {
  const back = v.sound.mark();
  const { at, end, kept, owed } = v;
  return () => {
    back();
    Object.assign(v, { at, end, kept, owed });
  };
}

// Reads on until there is sound up to frame `until`, or no more. False: not yet. In a
// `hurry`, what isn't there yet is silent instead.
function readVoice(v, until, hurry) {
  const need = 2 * (Math.min(until, v.end) - v.at);
  while (v.kept.length < need) {
    const s = v.sound.readAudio(AUDIO_RATE / 4);
    if (s.length) {
      const late = Math.min(v.owed, s.length);
      v.owed -= late;
      v.kept = spliced(v.kept, s.subarray(late));
    } else if (v.sound.ended()) {
      v.end = v.at + v.kept.length / 2; // the file's sound ends before the clip does
    } else if (hurry) {
      const missing = need - v.kept.length;
      v.owed += missing;
      v.kept = spliced(v.kept, new Float32Array(missing));
    } else return false;
    if (v.end <= v.at + v.kept.length / 2) return true;
  }
  return true;
}

// What voice v has up to frame `until`, moving on past it: { s, off }, off being how
// many samples after `base` it starts.
function takeVoice(v, base, until) {
  const frames = Math.max(0, Math.min(until, v.end) - v.at);
  const got = { s: v.kept.subarray(0, 2 * frames), off: 2 * (v.at - base) };
  v.kept = v.kept.subarray(2 * frames);
  v.at += frames;
  return got;
}
