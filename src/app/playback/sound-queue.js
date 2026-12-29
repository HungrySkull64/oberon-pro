'use strict';
// Queueing the edit's sound on the speakers. Half a second is always ready, so that a
// busy moment in the window can't be heard. When a setting changes, what is queued is
// made again from where it is heard now, and takes over in a quick crossfade.

const SOUND_RESTART = 0.1; // seconds until sound is back after a change of speed
const NEARLY_OUT = 0.05; // seconds queued that are too few to go on waiting
const CHANGE_LEAD = 0.025; // seconds from making sound to hearing it, at the least
const CHANGE_FADE = 0.008; // seconds the old and the new sound overlap
const SETTLING = 200; // ms after a change in which another is likely (a slider is dragged)
const AHEAD_SETTLING = 0.2; // seconds queued meanwhile, as it may all be made again

// Timeline time that the speakers take in at AudioContext time `when`.
const timeTakenIn = (when) => prog.origin + (when - prog.clockStart) * pace.speed;
const safeUntil = () => timeTakenIn(audioCtx.currentTime + AHEAD_SETTLING);

// Opens the edit's sound (mixer/desk.js) from timeline time t.
function startSound(t) {
  // Marks go back as far as what is queued, and stretching it for another speed holds some more.
  const back = AUDIO_AHEAD * pace.speed + 1;
  const edit = mixedEdit(t, { meters: stripMeters, back, trouble: lookForGone });
  stripMeters.begin();
  prog.sound = {
    ...{ edit, player: atPace(edit), next: t },
    ...{ queued: [], out: null, old: null, head: null, mark: null },
    changed: -Infinity,
  };
}

// Queues the sound that comes soon, playing at timeline time t. If there is none open
// yet it starts at `from`.
function progPump(t, from = t) {
  if (!prog.sound) startSound(from);
  const a = prog.sound;
  followSettings(a);
  const settling = performance.now() - a.changed < SETTLING;
  // About to run out: a file that isn't decoded in time mustn't hold up the others.
  a.edit.hurry(a.next < timeTakenIn(audioCtx.currentTime + NEARLY_OUT));
  queueSound(a, settling ? safeUntil() : t + AUDIO_AHEAD * pace.speed);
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

// Queues sound `a` up to timeline time `until`.
function queueSound(a, until) {
  const { speed } = pace;
  const end = tlDuration();
  while (a.next < until && a.next < end - 1e-6) {
    const piece = a.head || nextPiece(a);
    a.head = null;
    if (!piece) break;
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
  if (!a.out) openOut(a, when, skip > 0 || !!a.old || tl.clips.some((c) => hasSound(c) && crosses(c, from)));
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

// Makes a's queued sound again if a setting is another now. While that is being made nothing
// is changed again, or at every step of a slider it would start over and never be heard.
function followSettings(a) {
  if (a.old || !a.edit.follow()) return;
  a.changed = performance.now();
  makeAgain(a);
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
