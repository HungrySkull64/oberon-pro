'use strict';
// Timeline mode: plays the edit. Each clip gets its own engine player for its
// picture, started just before it's needed, unless that part was made ready (prepared.js); the sound is one mix (sound-queue.js). The clock is the
// sound card's, so picture follows sound. What shows on screen while paused is in
// still.js; playing backwards in rewind.js.
const prog = {
  playing: false,
  starting: false, // play was pressed, and the first pictures and sound are on their way
  origin: 0, // timeline time when the clock started
  clockStart: 0, // AudioContext time when the clock started
  video: new Map(), // clip id -> { player, clip, size, key }
  sound: null, // { edit, player, next, head, ... }  (sound-queue.js; next = timeline time of the next sample, head = a piece read early)
  sources: [],
  gain: null,
  token: 0,
  size: { w: 2, h: 2 }, // of the picture while paused
  playSize: { w: 2, h: 2 }, // and while playing
};

// Playing, or about to: what a pause has to stop.
const progOn = () => prog.playing || prog.starting || rewind.on;

const PREROLL = 0.6; // start the next clip's players this many seconds early
const preroll = () => PREROLL * pace.speed; // in seconds of the edit

// Works out both sizes from the project's shape and the preview's quality.
function sizeProgram() {
  prog.size = previewSize(project.w, project.h, quality.still());
  prog.playSize = previewSize(project.w, project.h, quality.playing());
}

function progClock() {
  if (!prog.playing) return tl.playhead;
  return prog.origin + Math.max(0, heardTime() - prog.clockStart) * pace.speed;
}

// The size of clip c's own picture, paused or playing. Enlarging goes in steps, so that
// dragging a size doesn't ask for a new decoder every time.
function clipSize(c, playing) {
  const size = playing ? prog.playSize : prog.size;
  const v = !isMade(c) && c.m.info?.video;
  if (!v) return size;
  const zoom = Math.ceil(largestScale(c) / 50) / 2; // the little that Steady enlarges isn't worth it here
  return previewLayerSize(size, { w: v.width, h: v.height }, zoom, LAYER_MOST[playing ? 'playing' : 'still']);
}

// ---------- Players ----------

function startVideo(c, t) {
  let v = prog.video.get(c.id);
  if (v) return v;
  const size = clipSize(c, true);
  const player = makePlayer(c.m, size, { audio: false });
  player.start(srcTime(c, Math.max(t, visibleFrom(c))), c.back);
  v = { player, clip: c, size, key: `clip${c.id}` };
  forgetLayer(v.key);
  prog.video.set(c.id, v);
  return v;
}

function stopProgSound() {
  prog.sound?.edit.stop();
  prog.sound = null;
  stopSources(prog.sources);
}

function stopAll() {
  for (const v of prog.video.values()) v.player.stop();
  prog.video.clear();
  closeParts();
  stopProgSound();
}

// ---------- Play and pause ----------

function drawLayers(layers) {
  composite(
    layers.map((l) => {
      const v = prog.video.get(l.clip.id);
      return { ...l, canvas: v && layerCanvas(v.key, undefined, v.size) };
    }),
  );
}

// Plays from the playhead, or goes on from there at another speed (below 0: backwards).
function progPlayAt(speed) {
  if (!tl.clips.length) return;
  if (prog.playing && speed > 0) {
    changeProgSpeed(speed);
    return;
  }
  if (!rewind.on && progOn()) progPause();
  stopRewind();
  setPace(speed);
  if (speed > 0) progPlayFrom(tl.playhead);
  else startRewind();
  showPace();
}

// The pictures play on; the sound still to come was made for the old speed.
function changeProgSpeed(speed) {
  const t = progClock();
  stopProgSound();
  setPace(speed);
  prog.origin = t;
  prog.clockStart = heardTime();
  progPump(t, timeTakenIn(audioCtx.currentTime + SOUND_RESTART));
  refreshTransport();
}

async function progPlayFrom(start) {
  if (prog.playing || !tl.clips.length) return;
  const token = ++prog.token;
  prog.starting = true;
  if (start >= tlDuration() - frameDur()) start = 0;
  tl.playhead = start;
  const t = start;
  await audioOut();
  if (!prog.gain) {
    prog.gain = audioCtx.createGain();
    prog.gain.connect(soundOut());
  }
  stopAll();
  const first = startPictures(t);
  startSound(t);
  // True once the first sound is decoded; it is kept for progPump.
  const soundReady = () => !!(prog.sound.head ||= nextPiece(prog.sound));
  // Wait for the first pictures and sound, so both are there from the start.
  const t0 = performance.now();
  while (
    token === prog.token &&
    performance.now() - t0 < 1500 &&
    (first.some((player) => !player.videoReady()) || !soundReady())
  )
    await pause(4);
  if (token !== prog.token) return;
  prog.starting = false;
  prog.playing = true;
  prog.origin = t;
  prog.clockStart = audioCtx.currentTime + 0.1;
  progPump(t);
  refreshTransport();
}

function progPause() {
  prog.token++;
  if (prog.playing) tl.playhead = snapFrame(Math.min(progClock(), tlDuration()));
  prog.starting = false;
  prog.playing = false;
  stopRewind();
  endPace();
  stopAll();
  renderPlayhead();
  refreshTransport();
  showProgramExact();
}

function progTick() {
  if (rewind.on) rewindTick(rewindProgram);
  if (!prog.playing) return;
  const t = progClock();
  tl.playhead = t;
  progPump(t);
  showPictures(t);
  renderPlayhead();
  followPlayhead();
  refreshTransport();
  if (t >= tlDuration()) progPause();
}

// Has the pictures for time t decoded: gives the players.
function startPictures(t) {
  const ready = readyPart(t);
  if (ready) return [openReadyPart(ready, t).player];
  return fromFiles(layersAt(t)).map((l) => startVideo(l.clip, t).player);
}

// The picture at t, made ready or drawn now, with what comes next warming up.
function showPictures(t) {
  const soon = t + preroll();
  const [now, next] = [readyPart(t), readyPart(soon)];
  sizeCanvas(prog.playSize.w, prog.playSize.h);
  if (now) showPart(now, t);
  else drawPlaying(t);
  startPictures(soon);
  closeParts([now, next]);
  for (const [id, v] of prog.video) {
    const wanted = tl.clips.includes(v.clip) && visibleTo(v.clip) >= t - 0.05 && visibleFrom(v.clip) <= soon + 0.05;
    if (wanted && !(now && next)) continue;
    v.player.stop();
    prog.video.delete(id);
  }
}

function drawPlaying(t) {
  const layers = layersAt(t);
  for (const l of fromFiles(layers)) {
    const v = startVideo(l.clip, t);
    const picture = layerCanvas(v.key, isDeep(l.clip.m), v.size);
    const at = srcTime(l.clip, t);
    if (v.player.drawFrameAt(at, picture)) picture.hasFrame = true;
    if (picture.hasFrame) keepUp(v, at, pace.speed * wayOf(l.clip) * speedNow(l.clip, t));
  }
  drawLayers(layers);
}
