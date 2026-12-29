'use strict';
// Timeline mode while paused: the frame under the playhead, moving the
// playhead, and catching up after an edit.
const stillPlayers = new Map(); // media path + size -> player
const stillImages = new Map(); // the same -> its frame: a picture looks the same at any time
const MAX_STILL_IMAGES = 24;
// A picture may have been changed in another app.
window.addEventListener('focus', () => stillImages.clear());

// shown: the exact frames on screen, if that is what's there. moved: when the playhead
// last did, and gap: how long after the time before.
// busy: the time of the frames being decoded, if any are.
const exactProg = { shown: null, wanted: 0, moved: -Infinity, gap: Infinity, busy: null };
// ms the playhead must rest before exact frames are worth decoding: longer than it
// takes to follow the mouse, which on a slow computer can be a while.
const SETTLE = { least: 40, most: 120 };
const settleTime = (gap) =>
  gap > SETTLE.most ? SETTLE.least : Math.max(SETTLE.least, Math.min(SETTLE.most, gap * 1.5));

const stillKey = (m, size) => `${pictureFile(m)}|${size.w}x${size.h}`;

async function exactPicture(c, t, size = clipSize(c)) {
  if (isMade(c)) return null; // composite() draws it
  const key = stillKey(c.m, size);
  if (stillImages.has(key)) return stillImages.get(key);
  if (!stillPlayers.has(key)) stillPlayers.set(key, makePlayer(c.m, size, { audio: false }));
  try {
    const [player, s] = [stillPlayers.get(key), srcTime(c, t)];
    const f = await (isSmooth(c) ? player.exactMoment(s) : player.exactFrame(Math.floor(s * mediaFps(c.m) + 1e-6)));
    if (f && c.m.kind === 'image') {
      if (stillImages.size >= MAX_STILL_IMAGES) stillImages.clear();
      stillImages.set(key, f);
    }
    return f;
  } catch (e) {
    setStatus(`Could not decode frame: ${e.message}`);
    lookForGone();
    return null;
  }
}

const showsStill = () => !prog.playing && view.mode === 'timeline';

// Can the pictures made ahead (strips.js) show these layers? With expectsStrip: now or soon?
const stripsCover = (layers, t, test = hasStrip) =>
  layers.every((l) => isStill(l.clip.m) || test(l.clip.m, srcTime(l.clip, t)));

// The picture for a clip that is there soonest.
const quickPicture = (c, t, size) => (isStill(c.m) ? exactPicture(c, t, size) : stripPicture(c.m, srcTime(c, t)));

// At once: the pictures made ahead, if every layer has one.
const showProgramStrips = newestWins(async () => {
  const t = tl.playhead;
  const layers = layersAt(t);
  if (!stripsCover(layers, t)) return;
  const { now } = stage;
  const pictures = await Promise.all(layers.map(({ clip }) => quickPicture(clip, t)));
  if (now !== stage.now) return; // another sequence was opened meanwhile
  // Not over the exact frame, if that got there first.
  if (!showsStill() || (exactProg.shown && exactProg.shown.t === tl.playhead)) return;
  exactProg.shown = null;
  sizeCanvas(prog.size.w, prog.size.h);
  composite(
    layers.map((l, i) => {
      const [key, picture] = [`strip${i}`, pictures[i]];
      const put = picture?.data ? putFrame : putPicture;
      return { ...l, canvas: picture && put(key, picture, clipSize(l.clip)) };
    }),
  );
});

// Waits until the playhead rests, unless only exact frames can follow it.
async function playheadRests() {
  for (;;) {
    const rest = rewind.on ? SETTLE.most : settleTime(exactProg.gap); // a rewind doesn't rest
    const left = exactProg.moved + rest - performance.now();
    if (left <= 0 || !stripsCover(layersAt(tl.playhead), tl.playhead, expectsStrip)) return;
    await pause(left);
  }
}

// Then: the exact frames.
const showProgramFrames = newestWins(async () => {
  await playheadRests();
  if (!showsStill()) return;
  const { wanted } = exactProg;
  const t = tl.playhead;
  const { now } = stage;
  const layers = layersAt(t);
  exactProg.busy = { t, clips: layers.map((l) => l.clip) };
  const sizes = layers.map((l) => clipSize(l.clip));
  const frames = await Promise.all(layers.map((l, i) => exactPicture(l.clip, t, sizes[i])));
  const { dropped } = exactProg.busy;
  exactProg.busy = null;
  if (dropped) return;
  if (!showsStill() || now !== stage.now) return;
  // Late: worth showing only if the playhead moved on and nothing better follows it.
  const late = wanted !== exactProg.wanted;
  if (late && (t === tl.playhead || stripsCover(layersAt(tl.playhead), tl.playhead))) return;
  sizeCanvas(prog.size.w, prog.size.h);
  const shown = layers.map((l, i) => ({ ...l, canvas: frames[i] ? putFrame(`still${i}`, frames[i], sizes[i]) : null }));
  exactProg.shown = { t, canvases: new Map(shown.map((l) => [l.clip.id, l.canvas])) };
  composite(shown);
});

// The playhead moved on while frames were being decoded: if pictures made ahead can
// follow it, stop, so the frames wanted now don't have to wait for the old ones.
function dropOldFrames() {
  const { busy } = exactProg;
  if (!busy || busy.t === tl.playhead || !stripsCover(layersAt(tl.playhead), tl.playhead)) return;
  busy.dropped = true;
  for (const c of busy.clips) {
    if (c.m.kind === 'video' && !isSequence(c.m)) stillPlayers.get(stillKey(c.m, clipSize(c)))?.dropExactFrame();
  }
}

function showProgramExact() {
  if (!showsStill()) return;
  exactProg.wanted++;
  dropOldFrames();
  showProgramStrips();
  showProgramFrames();
  fillStrips();
  prepareParts();
}

// Redraws the frame on screen after a change to how clips look, without
// decoding again, so controls can be dragged smoothly.
function redrawProgram() {
  lookAgain();
  prepareParts();
  if (prog.playing || view.mode !== 'timeline') return;
  const s = exactProg.shown;
  const layers = layersAt(tl.playhead);
  if (!s || s.t !== tl.playhead || layers.some((l) => !s.canvases.has(l.clip.id))) {
    showProgramExact();
    return;
  }
  composite(layers.map((l) => ({ ...l, canvas: s.canvases.get(l.clip.id) })));
}

function programSeek(t) {
  if (progOn()) progPause();
  playheadMovedTo(Math.max(0, t));
  showProgramAt(t);
}

function showProgramAt(t) {
  tl.playhead = Math.max(0, t);
  const now = performance.now();
  Object.assign(exactProg, { moved: now, gap: now - exactProg.moved });
  renderPlayhead();
  refreshTransport();
  showProgramExact();
}

function rewindProgram(t) {
  if (snapFrame(t) === tl.playhead) return;
  showProgramAt(snapFrame(t));
  followPlayhead();
}

// After an edit: what's on screen may have changed.
function programEdited() {
  lookAgain();
  lookForShake();
  if (progOn()) {
    progPause();
    return;
  }
  if (view.mode === 'timeline') {
    viewerShow(tl.clips.length ? 'video' : '', 'Drag clips onto the timeline');
    showProgramExact();
  }
  refreshTransport();
}

function programResize() {
  sizeProgram();
  lookAgain();
  exactProg.shown = null;
  stillPlayers.clear();
  stillImages.clear();
  if (view.mode === 'timeline') programEdited(); // the picture there stays until the new one is ready
}

view.modes.timeline = {
  play: () => progPlayAt(1),
  playAt: progPlayAt,
  pause: progPause,
  toggle: () => (progOn() ? progPause() : progPlayAt(1)),
  playing: () => prog.playing || rewind.on,
  seek: (t) => programSeek(snapFrame(t)),
  step: (n) => programSeek(snapFrame(tl.playhead + n * frameDur())),
  time: () => tl.playhead,
  duration: tlDuration,
  fps: () => project.fps,
  tick: progTick,
  markIn: () => {
    tl.markIn = snapFrame(tl.playhead);
    if (tl.markOut !== null && tl.markOut <= tl.markIn) tl.markOut = null;
    renderRuler();
  },
  markOut: () => {
    tl.markOut = snapFrame(tl.playhead);
    if (tl.markIn !== null && tl.markIn >= tl.markOut) tl.markIn = null;
    renderRuler();
  },
  clearMarks: () => {
    tl.markIn = null;
    tl.markOut = null;
    renderRuler();
  },
  enter: () => {
    sizeCanvas(prog.size.w, prog.size.h);
    $('clip-info').textContent = `${project.w}×${project.h} · ${rateLabel(project.fps)}`;
    programEdited();
  },
};

sizeProgram();
