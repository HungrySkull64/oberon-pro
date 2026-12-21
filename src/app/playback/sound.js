'use strict';
// The edit's sound: mixes each clip's sound and queues it on the speakers.
// Applies a clip's sound effects and transitions to a chunk of its sound, in place:
// `frames` stereo samples starting at timeline time t. Preview and export both
// use it. `state` lasts as long as the clip plays, for anything needing memory.
function mixClipSound(c, s, frames, t, state) {
  applySoundEffects(clipEffects(c, 'audio'), s, frames, c.in + (t - c.start), state);
  // Worked out every 256 samples.
  for (let i = 0; i < frames; i += 256) {
    const g = transitionMix(c, t + i / AUDIO_RATE);
    for (let j = i; j < Math.min(frames, i + 256); j++) {
      s[2 * j] *= g;
      s[2 * j + 1] *= g;
    }
  }
}

function startAudio(c, t) {
  let a = prog.audio.get(c.id);
  if (a) return a;
  // Sound before the media's start (a crossfade reaching back) is silence.
  const from = Math.max(t, visibleFrom(c), c.start - c.in);
  const player = makePlayer(c.m, { w: 2, h: 2 }, { video: false });
  player.start(c.in + (from - c.start));
  a = { player, clip: c, next: from, state: {} };
  prog.audio.set(c.id, a);
  return a;
}

// Queues sound for every clip that plays in the next AUDIO_AHEAD seconds.
function progPump(t) {
  const until = t + AUDIO_AHEAD;
  for (const c of tl.clips) {
    if (!hasSound(c) || visibleTo(c) <= t || visibleFrom(c) >= until + PREROLL) continue;
    startAudio(c, t);
  }
  for (const [id, a] of prog.audio) {
    const c = a.clip;
    const end = visibleTo(c);
    if (end <= t || !tl.clips.includes(c)) {
      a.player.stop();
      prog.audio.delete(id);
      continue;
    }
    // All queued. It stays listed until it has been heard, or it would be started
    // again from here and its last half second would play twice.
    if (a.next >= end - 1e-6) continue;
    while (a.next < until && a.next < end) {
      const s = a.head || a.player.readAudio(AUDIO_RATE / 4);
      a.head = null;
      if (!s.length) {
        if (a.player.ended()) a.next = end;
        break;
      }
      const frames = Math.min(s.length / 2, Math.ceil((end - a.next) * AUDIO_RATE));
      mixClipSound(c, s, frames, a.next, a.state);
      const when = prog.clockStart + (a.next - prog.origin);
      if (when >= audioCtx.currentTime) scheduleSamples(s, frames, when, prog.gain, prog.sources);
      a.next += frames / AUDIO_RATE;
    }
  }
}
