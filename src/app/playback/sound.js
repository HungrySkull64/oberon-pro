'use strict';
// The edit's sound: mixes each clip's sound and queues it on the speakers.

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
  const state = {};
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
  };
}

function startAudio(c, t) {
  let a = prog.audio.get(c.id);
  if (a) return a;
  const from = soundStart(c, t);
  a = { player: atPace(mixedSound(c, from)), clip: c, next: from };
  prog.audio.set(c.id, a);
  return a;
}

const SOUND_RESTART = 0.1; // seconds until sound is back after a change of speed

// Queues sound for every clip that plays in the next AUDIO_AHEAD seconds. A clip not
// queued yet starts at `from`.
function progPump(t, from = t) {
  const until = t + AUDIO_AHEAD * pace.speed;
  for (const c of tl.clips) {
    if (!hasSound(c) || visibleTo(c) <= t || visibleFrom(c) >= until + preroll()) continue;
    startAudio(c, from);
  }
  for (const [id, a] of prog.audio) {
    if (visibleTo(a.clip) <= t || !tl.clips.includes(a.clip)) {
      a.player.stop();
      prog.audio.delete(id);
    } else queueSound(a, until);
  }
}

// Queues clip sound `a` up to timeline time `until`. Once it is all queued it stays
// listed until it has been heard, or it would be started again from here and its last
// half second would play twice.
function queueSound(a, until) {
  const { speed } = pace;
  const end = visibleTo(a.clip);
  while (a.next < until && a.next < end - 1e-6) {
    const s = a.head || a.player.readAudio(AUDIO_RATE / 4);
    a.head = null;
    if (!s.length) {
      if (a.player.ended()) a.next = end;
      break;
    }
    const frames = Math.min(s.length / 2, Math.ceil(((end - a.next) / speed) * AUDIO_RATE));
    const when = prog.clockStart + (a.next - prog.origin) / speed;
    if (when >= audioCtx.currentTime) scheduleSamples(s, frames, when, prog.gain, prog.sources);
    a.next += (frames / AUDIO_RATE) * speed;
  }
}
