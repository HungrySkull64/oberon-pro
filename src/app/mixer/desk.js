'use strict';
// Mixing the edit's sound: the clips of each track, through the track's effects and
// fader, added up and through those of the whole mix. The preview, the export and a
// sequence placed in another all read this. No page elements here (test/mixer.test.js).

const LATE_START = 0.2; // seconds until a clip is heard whose track was silent before
const OPEN_AFTER = 3 * AUDIO_RATE; // frames a clip stays open once it is over: a change may go back to it

// Reads the edit's sound from timeline time `from`, as the engine's players do
// (readAudio, ended, stop, mark), without an end: after the last clip comes silence,
// with what the effects still hold. Also:
//   follow()     takes note of settings that changed; true if there are any
//   hurry        when true, a file that isn't decoded in time is silent meanwhile
//   waitingFor   the media it had to wait for last
// `watch` ({ piece(id, s, t) }) is shown what comes out of each strip.
function mixedEdit(from, watch) {
  const desk = { from, hurry: false, waitingFor: null, watch };
  const sum = addedStrips(desk);
  const sound = soundThrough(
    sum,
    () => soundsOn(stripEffects(MIX)),
    (n) => ({ t: from + n / AUDIO_RATE }),
  );
  let at = 0;
  let settings = mixSettings();
  return Object.assign(desk, {
    readAudio(most) {
      const s = sound.readAudio(most);
      const g = dbGain(project.volume);
      if (g !== 1) for (let i = 0; i < s.length; i++) s[i] *= g;
      if (project.mono) toMono(s, s.length / 2);
      watch?.piece(MIX, s, from + at / AUDIO_RATE);
      at += s.length / 2;
      return s;
    },
    ended: () => false,
    stop: sum.stop,
    mark() {
      const back = sound.mark();
      const was = at;
      return () => {
        back();
        at = was;
      };
    },
    follow() {
      const now = mixSettings();
      const changed = sum.follow() || !sameList(now, settings);
      settings = now;
      return changed;
    },
  });
}

const soundsOn = (effects) => clipEffects({ effects }, 'audio');

// What the mix depends on besides the sound of the tracks.
const mixSettings = () => [
  ...[stripEffects(MIX), project.volume, project.mono],
  ...TRACKS.flatMap((t) => [trackHeard(t.id), t.level, t.pan, t.duck]),
];

function toMono(s, frames) {
  for (let i = 0; i < frames; i++) s[2 * i] = s[2 * i + 1] = (s[2 * i] + s[2 * i + 1]) / 2;
}

// ---------- The tracks, added up ----------

function addedStrips(desk) {
  const strips = new Map(); // track id -> { voice, follow, duck }
  let at = 0;

  const open = () => {
    for (const t of soundingTracks()) if (!strips.has(t.id)) strips.set(t.id, openStrip(t.id, at, desk));
  };
  return {
    readAudio(most) {
      open();
      const until = at + (most >> 1);
      const all = [...strips].filter(([id]) => trackById(id));
      // All of them are asked, so that they decode side by side.
      if (!all.map(([, { voice }]) => readVoice(voice, until, desk.hurry)).every(Boolean)) return NO_SOUND;
      const out = new Float32Array(2 * (until - at));
      const heard = new Map(all.map(([id, { voice }]) => [id, takeVoice(voice, at, until).s.slice()]));
      const keys = new Map(all.map(([id]) => [id, duckKey(id, heard)]));
      for (const [id, { duck }] of all) {
        const t = trackById(id);
        const s = heard.get(id);
        const under = duckOf(t);
        if (under && keys.get(under.under)) duckUnder(s, keys.get(under.under), under, duck);
        addStrip(out, s, stripGains(t));
        desk.watch?.piece(id, s, desk.from + at / AUDIO_RATE);
      }
      at = until;
      return out;
    },
    ended: () => false,
    stop() {
      for (const { voice } of strips.values()) voice.sound.stop();
      strips.clear();
    },
    mark() {
      const backs = [...strips.values()].map(({ voice, duck }) => {
        const back = markVoice(voice);
        const was = { ...duck };
        return () => {
          back();
          Object.assign(duck, { db: 0, quiet: undefined }, was);
        };
      });
      const was = at;
      return () => {
        backs.forEach((back) => back());
        at = was;
      };
    },
    // Asks every strip, so each takes note.
    follow: () => [...strips.values()].map((x) => x.follow()).some(Boolean),
  };
}

// What others hear of track `id` to make way for it, before anything is turned down:
// two tracks can make way for each other. Null if it isn't heard at all.
function duckKey(id, heard) {
  const wanted = TRACKS.some((t) => t.duck?.under === id);
  return wanted && trackHeard(id) ? heard.get(id).slice() : null;
}

// Turns `s` to its strip's level and side, and adds it to the mix.
function addStrip(out, s, [left, right]) {
  for (let i = 0; i < s.length; i += 2) {
    out[i] += s[i] *= left;
    out[i + 1] += s[i + 1] *= right;
  }
}

// ---------- One track ----------

// Track `id` from frame `at` of the desk on, with its effects.
function openStrip(id, at, desk) {
  const start = desk.from + at / AUDIO_RATE;
  const clips = addedClips(id, start, desk);
  const through = soundThrough(
    clips,
    () => soundsOn(stripEffects(id)),
    (n) => ({ t: start + n / AUDIO_RATE }),
  );
  const sound = keptSound(through, () => [stripEffects(id)]);
  return { voice: newVoice(sound, at), follow: () => sound.follow(clips.follow()), duck: {} };
}

// A track's clips, added up from timeline time `from`.
function addedClips(id, from, desk) {
  const voices = new Map(); // clip id -> voice, with the clip as `c`
  let at = 0;

  // Opens the clips heard before frame `until`, or soon after.
  const open = (until) => {
    const [a, b] = [at, until].map((n) => from + n / AUDIO_RATE);
    for (const c of tl.clips) {
      if (c.track !== id || voices.has(c.id) || !hasSound(c)) continue;
      if (visibleTo(c) <= a || visibleFrom(c) >= b + Math.max(PREROLL, preroll())) continue;
      voices.set(c.id, clipVoice(c, from, at && visibleFrom(c) < a ? a + LATE_START : a));
    }
  };
  const close = (key, v) => {
    v.sound.stop();
    voices.delete(key);
  };
  const isReady = (v, until) => {
    const ready = readVoice(v, until, desk.hurry);
    if (!ready) desk.waitingFor = v.c.m;
    return ready;
  };
  return {
    readAudio(most) {
      const until = at + (most >> 1);
      open(until);
      const heard = [...voices.values()].filter((v) => v.at < until);
      if (!heard.map((v) => isReady(v, until)).every(Boolean)) return NO_SOUND;
      const out = new Float32Array(2 * (until - at));
      for (const v of heard) {
        const { s, off } = takeVoice(v, at, until);
        for (let i = 0; i < s.length; i++) out[off + i] += s[i];
      }
      at = until;
      for (const [key, v] of voices) if (v.end + OPEN_AFTER < at) close(key, v);
      return out;
    },
    ended: () => false,
    stop() {
      for (const [key, v] of voices) close(key, v);
    },
    mark() {
      const backs = new Map([...voices].map(([key, v]) => [key, markVoice(v)]));
      const was = at;
      return () => {
        // One opened since goes back to its start.
        for (const [key, v] of voices) (backs.get(key) || v.born)();
        at = was;
      };
    },
    follow: () => [...voices.values()].map((v) => v.sound.follow()).some(Boolean),
  };
}

// Clip c's sound from timeline time t on. Frames are counted from `from`.
function clipVoice(c, from, t) {
  const start = soundStart(c, t);
  const frame = (time) => Math.round((time - from) * AUDIO_RATE);
  const sound = keptSound(mixedSound(c, start), () => clipSettings(c));
  return Object.assign(newVoice(sound, frame(start), Math.max(frame(start), frame(visibleTo(c)))), { c });
}

// What a clip's sound depends on that can change while it plays.
const clipSettings = (c) => [c, prevAdjacent(c), nextAdjacent(c)].map((x) => x && x.effects);
