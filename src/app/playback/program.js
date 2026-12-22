'use strict';
// Timeline mode: plays the edit. Each clip gets its own engine players (one for
// picture, one for sound) started just before they're needed. The clock is the
// sound card's, so picture follows sound. What shows on screen while paused is in
// still.js.
const prog = {
  playing: false,
  origin: 0, // timeline time when the clock started
  clockStart: 0, // AudioContext time when the clock started
  video: new Map(), // clip id -> { player, clip, key }
  audio: new Map(), // clip id -> { player, clip, next, state, head }  (next = timeline time of the next sample, head = sound read early)
  sources: [],
  gain: null,
  token: 0,
  size: { w: 2, h: 2 },
};

const PREROLL = 0.6; // start the next clip's players this many seconds early

function progSize() {
  return previewSize(project.w, project.h);
}

function progClock() {
  if (!prog.playing) return tl.playhead;
  return prog.origin + Math.max(0, heardTime() - prog.clockStart);
}

// ---------- Players ----------

function startVideo(c, t) {
  let v = prog.video.get(c.id);
  if (v) return v;
  const player = makePlayer(c.m, prog.size, { audio: false });
  player.start(srcTime(c, Math.max(t, visibleFrom(c))));
  v = { player, clip: c, key: `clip${c.id}` };
  forgetLayer(v.key);
  prog.video.set(c.id, v);
  return v;
}

function stopAll() {
  for (const v of prog.video.values()) v.player.stop();
  for (const a of prog.audio.values()) a.player.stop();
  prog.video.clear();
  prog.audio.clear();
  stopSources(prog.sources);
}

// ---------- Play and pause ----------

function drawLayers(layers) {
  composite(
    layers.map((l) => {
      const v = prog.video.get(l.clip.id);
      return { ...l, canvas: v && layerCanvas(v.key) };
    }),
  );
}

function progPlay() {
  return progPlayFrom(tl.playhead);
}

async function progPlayFrom(start) {
  if (prog.playing || !tl.clips.length) return;
  const token = ++prog.token;
  if (start >= tlDuration() - frameDur()) start = 0;
  tl.playhead = start;
  const t = start;
  await audioOut();
  if (!prog.gain) {
    prog.gain = audioCtx.createGain();
    prog.gain.connect(soundOut());
  }
  stopAll();
  const first = layersAt(t);
  for (const l of fromFiles(first)) startVideo(l.clip, t);
  for (const c of tl.clips) if (hasSound(c) && visibleFrom(c) <= t && visibleTo(c) > t) startAudio(c, t);
  // True once a clip's first sound is decoded; it is kept for progPump.
  const soundReady = (a) => {
    a.head ||= a.player.readAudio(AUDIO_RATE / 4);
    if (!a.head.length) a.head = null;
    return a.head || a.player.ended();
  };
  // Wait for the first pictures and sound, so both are there from the start.
  const t0 = performance.now();
  while (
    performance.now() - t0 < 1500 &&
    (fromFiles(first).some((l) => !prog.video.get(l.clip.id).player.videoReady()) ||
      ![...prog.audio.values()].every(soundReady))
  ) {
    if (token !== prog.token) return;
    await new Promise((r) => setTimeout(r, 4));
  }
  if (token !== prog.token) return;
  prog.playing = true;
  prog.origin = t;
  prog.clockStart = audioCtx.currentTime + 0.1;
  progPump(t);
  refreshTransport();
}

function progPause() {
  prog.token++;
  if (prog.playing) tl.playhead = snapFrame(Math.min(progClock(), tlDuration()));
  prog.playing = false;
  stopAll();
  renderPlayhead();
  refreshTransport();
  showProgramExact();
}

function progTick() {
  if (!prog.playing) return;
  const t = progClock();
  tl.playhead = t;
  progPump(t);
  // Picture: every layer now, with the next ones warming up.
  const layers = layersAt(t);
  for (const l of fromFiles(layers)) {
    const v = startVideo(l.clip, t);
    const f = v.player.frameAt(srcTime(l.clip, t));
    if (f) putFrame(v.key, f);
  }
  drawLayers(layers);
  for (const l of fromFiles(layersAt(t + PREROLL))) startVideo(l.clip, t + PREROLL);
  for (const [id, v] of prog.video) {
    if (!tl.clips.includes(v.clip) || visibleTo(v.clip) < t - 0.05 || visibleFrom(v.clip) > t + PREROLL + 0.05) {
      v.player.stop();
      prog.video.delete(id);
    }
  }
  renderPlayhead();
  followPlayhead();
  refreshTransport();
  if (t >= tlDuration()) progPause();
}
