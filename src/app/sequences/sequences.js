'use strict';
// The sequences of a project: edits side by side, each with its own tracks, size,
// markers and undo. One is on stage: its edit is in `tl`, its tracks in TRACKS and
// its settings in `project`, which is what the rest of the app works with. The
// others wait here. No page elements here (test/sequences.test.js).
//
// A sequence can be placed in another like a piece of media, so it has what media
// has: a kind, name, path (made up, there is no file), folder, info and peaks.
const emptyWork = () => ({
  ...{ clips: [], markers: [], markIn: null, markOut: null, playhead: 0, zoom: 60, nextId: 1, nextLink: 1 },
  ...{ selected: new Set(), trans: null, undo: [], redo: [] },
});
const STAGE_FIELDS = Object.keys(emptyWork());

function makeSequence(id, name, more = {}) {
  return {
    ...{ kind: 'sequence', id, name, path: `sequence:${id}`, folder: null, error: null },
    open: true, // has a tab above the timeline
    info: null, // set by measureSequences
    peaks: null,
    settings: { ...project, effects: [], unknownEffects: [] },
    tracks: defaultTracks(),
    work: emptyWork(),
    ...more,
  };
}

const sequences = [makeSequence(1, 'Sequence 1')];
const stage = { now: sequences[0] };

// ---------- On and off the stage ----------

// Notes how the sequence on stage is now, so that all of them can be read alike.
function putAway() {
  const { now } = stage;
  now.work = Object.fromEntries(STAGE_FIELDS.map((key) => [key, tl[key]]));
  now.tracks = [...TRACKS];
  now.settings = { ...project };
}

function bringOn(s) {
  stage.now = s;
  Object.assign(tl, s.work);
  TRACKS.splice(0, TRACKS.length, ...s.tracks);
  Object.assign(project, s.settings);
}

// Runs `job` as if sequence s were on stage: how one placed in another is drawn and
// heard by the very code that plays the edit. `job` must finish at once (no await).
function inSequence(s, job) {
  const before = stage.now;
  if (s === before) return job();
  putAway();
  bringOn(s);
  try {
    return job();
  } finally {
    putAway();
    bringOn(before);
  }
}

// ---------- What is in what ----------

const clipsOf = (s) => (s === stage.now ? tl.clips : s.work.clips);
const placedIn = (s) => new Set(clipsOf(s).flatMap((c) => (isSequence(c.m) ? [c.m] : [])));

// Is x sequence s itself, or somewhere inside it?
// `seen` are the ones looked in already, as one can be placed in many.
function holds(s, x, seen = new Set()) {
  if (s === x) return true;
  if (seen.has(s)) return false;
  seen.add(s);
  return [...placedIn(s)].some((inner) => holds(inner, x, seen));
}

const usesOf = (m) => sequences.filter((s) => clipsOf(s).some((c) => c.m === m));

// Why media m can't go into the edit, or null. A sequence inside itself would never end.
function placingTrouble(m) {
  if (!isSequence(m)) return isStill(m) || snapFrame(mediaLength(m)) > 0 ? null : lengthTrouble(m);
  if (m === stage.now) return "A sequence can't go inside itself";
  if (holds(m, stage.now)) return `${m.name} already has ${stage.now.name} in it, so it can't go in here`;
  return m.info?.duration ? null : `${m.name} is still empty`;
}

const lengthTrouble = (m) =>
  mediaLength(m)
    ? `${m.name} is shorter than one frame, so it can't be placed`
    : `${m.name} doesn't say how long it is, so it can't be placed. Turning it into an MP4 first helps`;

// Undo and paste can bring back a clip of a sequence that has since been deleted,
// or that has come to hold this one.
function checkPlaced() {
  tl.clips = tl.clips.filter((c) => !isSequence(c.m) || !holds(c.m, stage.now));
  for (const s of placedIn(stage.now)) bringBack(s);
}

function bringBack(s) {
  if (sequences.includes(s)) return;
  sequences.push(s);
  for (const inner of placedIn(s)) bringBack(inner);
}

// The files these clips play, also inside sequences.
function filesUsed(clips, seen = new Set()) {
  const inside = (s) => (seen.has(s) ? [] : filesUsed(clipsOf(seen.add(s) && s), seen));
  return [...new Set(clips.flatMap((c) => (isSequence(c.m) ? inside(c.m) : c.m.path)).filter(Boolean))];
}

function freeSequenceName(wanted, self) {
  const taken = new Set(sequences.filter((s) => s !== self).map((s) => s.name.toLowerCase()));
  let name = wanted;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${wanted} ${n}`;
  return name;
}

// "Sequence 4", when there are three.
function nextSequenceName() {
  const taken = new Set(sequences.map((s) => s.name.toLowerCase()));
  let n = sequences.length + 1;
  while (taken.has(`sequence ${n}`)) n++;
  return `Sequence ${n}`;
}

// Adds one after the one on stage.
function addSequence(name, more) {
  const id = Math.max(...sequences.map((s) => s.id), stage.lastId || 0) + 1;
  stage.lastId = id; // a deleted one can come back, so its number isn't used again
  const s = makeSequence(id, name, more);
  sequences.splice(sequences.indexOf(stage.now) + 1, 0, s);
  return s;
}

// ---------- As media ----------

// Works out how long each sequence is and its waveform. Call it when one leaves the
// stage or a file's waveform arrives; the innermost go first, as others need them.
function measureSequences() {
  const done = new Set();
  const measure = (s) => {
    if (done.has(s)) return;
    done.add(s);
    placedIn(s).forEach(measure);
    inSequence(s, () => {
      const depth = Math.max(8, ...tl.clips.map((c) => c.m?.info?.video?.depth || 8)); // its best clip's
      s.info = {
        duration: tlDuration(),
        video: { width: project.w, height: project.h, ...rateParts(project.rate), codec: 'sequence', depth },
        audio: { codec: 'sequence', sampleRate: AUDIO_RATE, channels: 'stereo' },
      };
      s.peaks = stagePeaks();
    });
  };
  sequences.forEach(measure);
}

function rateParts(rate) {
  const { num, den } = parseRate(rate);
  return { fpsNum: num, fpsDen: den };
}

// The waveform of the edit on stage, put together from those of its clips.
function stagePeaks() {
  const out = new Float32Array(Math.ceil(tlDuration() * WAVE_PER_SECOND));
  for (const c of tl.clips.filter((x) => x.m.peaks && hasSound(x))) {
    const gain = Math.max(...stripGains(trackById(c.track)));
    const end = Math.min(out.length, Math.ceil(clipEnd(c) * WAVE_PER_SECOND));
    for (let i = Math.floor(c.start * WAVE_PER_SECOND); i < end; i++) {
      const t = Math.max(c.in, Math.min(c.out, mediaTime(c, i / WAVE_PER_SECOND)));
      const loud = c.m.peaks[Math.floor(t * WAVE_PER_SECOND)] || 0;
      out[i] = Math.max(out[i], loud * clipGain(c, t) * gain);
    }
  }
  return out;
}

// Time t in a sequence, as the start of the frame that shows then.
const sequenceTime = (s, t) => {
  const { fpsNum, fpsDen } = s.info.video;
  return (Math.max(0, Math.floor((t * fpsNum) / fpsDen + 1e-3)) * fpsDen) / fpsNum;
};
