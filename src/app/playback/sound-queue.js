'use strict';
// Queueing the edit's sound on the speakers. Half a second is always ready, so that a
// busy moment in the window can't be heard. When a setting changes, what is queued is
// made again from where it is heard now, and takes over in a quick crossfade.

const SOUND_RESTART = 0.1; // seconds until sound is back after a change of speed
const COLD_START = 0.2; // and until a clip is heard whose track was silent before
const CHANGE_LEAD = 0.025; // seconds from making sound to hearing it, at the least
const CHANGE_FADE = 0.008; // seconds the old and the new sound overlap
const SETTLING = 200; // ms after a change in which another is likely (a slider is dragged)
const AHEAD_SETTLING = 0.2; // seconds queued meanwhile, as it may all be made again

// What the sound of clip c depends on that can change while it plays. Lists of effects
// are always replaced, never changed in place.
const soundSettings = (c) => [hasSound(c), ...[c, prevAdjacent(c), nextAdjacent(c)].map((x) => x && x.effects)];

// Timeline time that the speakers take in at AudioContext time `when`.
const timeTakenIn = (when) => prog.origin + (when - prog.clockStart) * pace.speed;
const safeUntil = () => timeTakenIn(audioCtx.currentTime + AHEAD_SETTLING);

function startAudio(c, t) {
  const a = prog.audio.get(c.id);
  if (a) return a;
  const from = soundStart(c, t);
  const fresh = {
    ...{ player: atPace(mixedSound(c, from)), clip: c, next: from },
    ...{ queued: [], out: null, old: null, head: null, mark: null },
    ...{ settings: soundSettings(c), changed: -Infinity, wait: 0 },
  };
  prog.audio.set(c.id, fresh);
  return fresh;
}

// Queues sound for every clip that plays soon, playing at timeline time t. A clip not
// queued yet starts at `from`.
function progPump(t, from = timeTakenIn(audioCtx.currentTime + COLD_START)) {
  const until = t + AUDIO_AHEAD * pace.speed;
  for (const c of tl.clips) {
    if (!hasSound(c) || visibleTo(c) <= t || visibleFrom(c) >= until + preroll()) continue;
    startAudio(c, from);
  }
  for (const [id, a] of prog.audio) {
    if (visibleTo(a.clip) <= t || !tl.clips.includes(a.clip)) {
      a.player.stop();
      prog.audio.delete(id);
      continue;
    }
    followSettings(a);
    const settling = performance.now() - a.changed < SETTLING;
    queueSound(a, settling ? safeUntil() : until);
  }
}

// The next piece of a's sound with the way back to before it, or null if there is none yet.
function nextPiece(a) {
  a.mark ||= a.player.mark();
  const s = a.player.readAudio(AUDIO_RATE / 4);
  if (!s.length) return null;
  const { mark } = a;
  a.mark = null;
  return { s, mark };
}

// Queues clip sound `a` up to timeline time `until`. Once it is all queued it stays
// listed until it has been heard, or it would be started again from here and its last
// half second would play twice.
function queueSound(a, until) {
  const { speed } = pace;
  const end = visibleTo(a.clip);
  while (a.next < until && a.next < end - 1e-6) {
    const piece = a.head || nextPiece(a);
    a.head = null;
    if (!piece) {
      if (a.player.ended()) a.next = end;
      break;
    }
    const frames = Math.min(piece.s.length / 2, Math.ceil(((end - a.next) / speed) * AUDIO_RATE));
    const from = a.next;
    a.next += (frames / AUDIO_RATE) * speed;
    playPiece(a, { ...piece, from, frames, when: prog.clockStart + (from - prog.origin) / speed });
  }
}

// Puts a piece on the speakers, without the start of it that would come too late.
function playPiece(a, { s, mark, from, frames, when }) {
  const until = when + frames / AUDIO_RATE;
  const now = audioCtx.currentTime;
  a.queued = a.queued.filter((q) => q.until > now);
  const inTime = when >= (a.out ? now : now + CHANGE_LEAD);
  const skip = inTime ? 0 : Math.ceil((now + CHANGE_LEAD - when) * AUDIO_RATE);
  if (skip >= frames) return;
  when += skip / AUDIO_RATE;
  if (!a.out) openOut(a, when, skip > 0 || from > visibleFrom(a.clip) + 1e-6);
  const source = scheduleSamples(s.subarray(2 * skip), frames - skip, when, a.out, prog.sources);
  a.queued.push({ source, mark, from, until });
}

// Lets a's pieces be heard from `when` on, and fades out those they take over from.
function openOut(a, when, softly) {
  a.out = audioCtx.createGain();
  a.out.connect(prog.gain);
  if (softly) {
    a.out.gain.value = 0; // for a sample that comes just before `when`
    a.out.gain.setValueAtTime(0, when);
    a.out.gain.linearRampToValueAtTime(1, when + CHANGE_FADE);
  }
  if (a.old) fadeAway(a.old, when);
  a.old = null;
}

// Takes what a has queued off its hands: { out, sources }.
function takeOff(a) {
  const old = a.old || { out: a.out, sources: a.queued.map((q) => q.source) };
  Object.assign(a, { out: null, queued: [] });
  return old;
}

function fadeAway({ out, sources }, when) {
  if (!out) return;
  out.gain.setValueAtTime(1, when);
  out.gain.linearRampToValueAtTime(0, when + CHANGE_FADE);
  for (const s of sources) s.stop(when + CHANGE_FADE);
}

// ---------- A setting changed ----------

// Makes a's queued sound again if its settings are others now. Effects that take long to
// work out are not made again at every step of a slider, or the window would stutter.
function followSettings(a) {
  const now = performance.now();
  const settings = soundSettings(a.clip);
  if (now < a.wait || settings.every((x, i) => x === a.settings[i])) return;
  a.settings = settings;
  a.changed = now;
  makeAgain(a);
  a.wait = now + 2 * (performance.now() - now);
}

// Goes back to the piece that is heard next, and makes enough from there to be safe.
function makeAgain(a) {
  const soon = audioCtx.currentTime + CHANGE_LEAD;
  const at = a.queued.findIndex((q) => q.until > soon);
  if (at < 0) return; // all that comes is still to be made
  const { mark, from } = a.queued[at];
  a.old = takeOff(a);
  mark();
  Object.assign(a, { next: from, head: null, mark: null });
  queueSound(a, safeUntil());
}
