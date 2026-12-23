'use strict';
// Hearing the sound while the playhead is dragged: grains (grains.js) from
// where it is now, as long as it moves. The sound around it is read a couple of
// seconds at a time, with the clips' effects and volume on.
const SCRUB_SOUND_KEY = 'wavecut.scrub-sound';
const PIECE = 2; // seconds of sound read at once
const PIECES_KEPT = 40;
const LOADING_MOST = 3; // pieces read at the same time
const STILL_MOVING = 90; // ms since the last move that count as moving

const scrubSound = {
  on: localStorage.getItem(SCRUB_SOUND_KEY) !== 'off',
  active: false, // while the button is down
  drag: 0, // counts the drags
  want: null, // { t, at }: where the playhead went, and when
  back: false, // moving backwards
  pieces: [], // { id, from, to, asked, samples, frames, done }: times on the
  // timeline, asked being where the playhead was (null: read ahead of it)
  next: 0, // when the next grain is due, in AudioContext time
  before: null, // what would follow the last grain
  heard: null, // the last place heard
  sources: [],
};

// What can be heard: { id, from, to, open(t) }.
function scrubVoices() {
  if (view.mode === 'source') {
    if (!src.m || !src.m.info || !src.m.info.audio) return [];
    const open = (t) => {
      const player = makePlayer(src.m, { w: 2, h: 2 }, { video: false });
      player.start(t);
      return player;
    };
    return [{ id: src.m.path, from: 0, to: src.duration, open }];
  }
  return tl.clips.filter(hasSound).map((c) => ({
    id: c.id,
    from: soundStart(c, visibleFrom(c)),
    to: visibleTo(c),
    open: (t) => throughStrips(c, t),
  }));
}

// Clip c by itself, with what its track and the whole mix do to it.
function throughStrips(c, from) {
  const t = trackById(c.track);
  const player = soundThrough(
    mixedSound(c, from),
    () => soundsOn([...stripEffects(t.id), ...stripEffects(MIX)]),
    (n) => ({ t: from + n / AUDIO_RATE }),
  );
  const readAudio = (most) => {
    const s = player.readAudio(most);
    const gains = stripGains(t).map((g) => g * dbGain(project.volume));
    addStrip(new Float32Array(s.length), s, gains);
    if (project.mono) toMono(s, s.length / 2);
    return s;
  };
  return { ...player, readAudio };
}

// ---------- Reading ahead ----------

const covers = (p, id, t) => p.id === id && p.from <= t && p.to > t;
const isLoading = (p) => !p.done;

async function readPiece(voice, piece) {
  const { drag } = scrubSound;
  const player = voice.open(piece.from);
  const most = Math.round((piece.to - piece.from) * AUDIO_RATE);
  while (scrubSound.active && drag === scrubSound.drag && piece.frames < most) {
    const s = player.readAudio(AUDIO_RATE / 4);
    if (!s.length) {
      if (player.ended()) break;
      await pause(5);
      continue;
    }
    const frames = Math.min(s.length / 2, most - piece.frames);
    piece.samples.set(s.subarray(0, 2 * frames), 2 * piece.frames);
    piece.frames += frames;
  }
  player.stop();
}

// Has the sound at t read, and what comes after it in the direction of the drag.
function readAround(t) {
  const { pieces, back } = scrubSound;
  for (const v of scrubVoices()) {
    for (const at of [t, t + (back ? -PIECE : PIECE) / 3]) {
      if (at < v.from || at >= v.to || pieces.some((p) => covers(p, v.id, at))) continue;
      if (pieces.filter(isLoading).length >= LOADING_MOST) return;
      const from = Math.max(v.from, at - (back ? 0.9 : 0.1) * PIECE);
      const to = Math.min(v.to, from + PIECE);
      const samples = new Float32Array(2 * Math.ceil((to - from) * AUDIO_RATE));
      const piece = { id: v.id, from, to, asked: at === t ? t : null, samples, frames: 0, done: false };
      pieces.push(piece);
      readPiece(v, piece)
        .catch(() => {}) // no sound there: the drag itself goes on
        .finally(() => {
          piece.done = true;
        });
    }
  }
  while (pieces.length > PIECES_KEPT && pieces[0].done) pieces.shift();
}

// ---------- Playing ----------

// Is there enough sound to play from t? At the end of a clip, whatever is left.
const readyAt = (p, t) => p.from <= t && p.from + p.frames / AUDIO_RATE > t + (p.done ? 0 : GRAIN / AUDIO_RATE);

// Where to take the next grain from: the playhead, or in a fast drag the latest
// place whose sound arrived. null: nothing (new) to hear.
function grainPlace() {
  const { want, pieces, heard } = scrubSound;
  if (pieces.some((p) => readyAt(p, want.t))) {
    return performance.now() - want.at < STILL_MOVING || heard !== want.t ? want.t : null;
  }
  const late = pieces.findLast((p) => p.asked !== null && readyAt(p, p.asked));
  return late && !late.played && performance.now() - want.at < 3 * STILL_MOVING ? late.asked : null;
}

function playGrain(t, when) {
  const start = Math.round(t * AUDIO_RATE) - REACH;
  const around = new Float32Array(2 * (GRAIN + 2 * REACH));
  const used = new Set();
  for (const p of scrubSound.pieces) {
    if (used.has(p.id) || !readyAt(p, t)) continue; // pieces of one clip can overlap
    used.add(p.id);
    p.played = true;
    addPiece(around, start, p.samples, Math.round(p.from * AUDIO_RATE), p.frames);
  }
  const { samples, after } = cutGrain(around, scrubSound.before);
  scrubSound.before = after;
  scrubSound.heard = t;
  scheduleSamples(samples, GRAIN, when, null, scrubSound.sources);
}

async function scrubSoundLoop() {
  const drag = ++scrubSound.drag;
  await audioOut();
  while (scrubSound.active && drag === scrubSound.drag) {
    readAround(scrubSound.want.t);
    const now = audioCtx.currentTime;
    if (scrubSound.next < now + 0.03) {
      const t = grainPlace();
      if (t === null) scrubSound.before = null;
      else {
        if (scrubSound.next < now + 0.005) {
          scrubSound.next = now + 0.005;
          scrubSound.before = null;
        }
        playGrain(t, scrubSound.next);
        scrubSound.next += HOP / AUDIO_RATE;
      }
    }
    await pause(8);
  }
}

// ---------- For whoever moves the playhead ----------

// Call for every place a drag puts the playhead, and endScrubSound when it ends.
function scrubSoundAt(t) {
  if (!scrubSound.on || isRecording()) return; // the microphone would hear it
  const { want } = scrubSound;
  soundFollows(t, want && want.t !== t ? t < want.t : scrubSound.active && scrubSound.back);
}

// The same for a playhead that moves by itself (rewind.js).
function soundFollows(t, back) {
  const { want } = scrubSound;
  scrubSound.back = back;
  if (!want || want.t !== t) scrubSound.want = { t, at: performance.now() };
  if (scrubSound.active) return;
  // The edit may have changed since the last drag: read its sound again.
  Object.assign(scrubSound, { active: true, next: 0, pieces: [], before: null, heard: null });
  scrubSoundLoop();
}

function endScrubSound() {
  Object.assign(scrubSound, { active: false, want: null, pieces: [] });
}

function toggleScrubSound() {
  scrubSound.on = !scrubSound.on;
  localStorage.setItem(SCRUB_SOUND_KEY, scrubSound.on ? 'on' : 'off');
  if (!scrubSound.on && !rewind.on) endScrubSound();
  showScrubSound();
  setStatusHint(scrubSound.on ? 'You hear the sound while dragging the playhead' : 'Dragging the playhead is silent');
}

const showScrubSound = () => showPressed($('t-scrub-sound'), scrubSound.on);

$('t-scrub-sound').addEventListener('click', toggleScrubSound);
showScrubSound();
