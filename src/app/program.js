'use strict';
// Timeline mode: plays the edit. Each clip gets its own engine players (one for
// picture, one for sound) started just before they're needed. Video tracks
// are layered bottom (V1) to top (V2) with each clip's motion and opacity;
// transitions blend neighbours; all sound is mixed. The clock is the sound
// card's, so picture follows sound.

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

function progSize() { return previewSize(project.w, project.h); }
// Where in its media a clip is at timeline time t (held at the media's ends).
function srcTime(c, t) {
  const s = c.in + (t - c.start);
  const len = mediaLength(c.m);
  return Math.max(0, Math.min(s, Number.isFinite(len) ? len - 0.5 / mediaFps(c.m) : s));
}

// ---------- Transitions ----------

// How far a clip reaches beyond its edges to overlap a crossfade.
function reachBefore(c) { return c.tin > 0 && prevAdjacent(c) ? c.tin / 2 : 0; }
function reachAfter(c) { const n = nextAdjacent(c); return n && n.tin > 0 ? n.tin / 2 : 0; }
function visibleFrom(c) { return c.start - reachBefore(c); }
function visibleTo(c) { return clipEnd(c) + reachAfter(c); }

// 0..1: how loud a clip is at t, from its transitions (equal-power curves).
// What transitions do to the picture is in fx/layers.js.
function transitionMix(c, t) {
  let k = 1;
  const ramp = (a) => Math.sin((Math.max(0, Math.min(1, a)) * Math.PI) / 2);
  if (c.tin > 0) k *= ramp((t - (prevAdjacent(c) ? c.start - c.tin / 2 : c.start)) / c.tin);
  const n = nextAdjacent(c);
  if (n && n.tin > 0) k *= ramp(1 - (t - (clipEnd(c) - n.tin / 2)) / n.tin);
  else if (c.tout > 0) k *= ramp((clipEnd(c) - t) / c.tout);
  return k;
}

// Every picture visible at t, bottom first, with how strongly it shows (alpha).
function layersAt(t) {
  const out = [];
  for (const tr of [...TRACKS].reverse()) {
    if (tr.kind !== 'video') continue;
    const here = tl.clips.filter((c) => c.track === tr.id && !c.disabled && visibleFrom(c) <= t + 1e-9 && visibleTo(c) > t + 1e-9);
    // Outgoing before incoming, so the incoming one fades in on top.
    here.sort((a, b) => a.start - b.start);
    for (const c of here) {
      const transitions = pictureTransitions(c, t);
      out.push({ clip: c, t, alpha: dissolveAlpha(transitions), transitions });
    }
  }
  return out;
}

// How much a clip is enlarged (1 = fits the frame). Export decodes enlarged clips
// at a bigger size so they stay sharp.
const clipZoom = (c) => clipPlacement(c).scale / 100;

const hasSound = (c) => !!(c.m.info && c.m.info.audio) && !c.disabled;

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

function stopAll() {
  for (const v of prog.video.values()) v.player.stop();
  for (const a of prog.audio.values()) a.player.stop();
  prog.video.clear();
  prog.audio.clear();
  stopSources(prog.sources);
}

// ---------- Sound ----------

// Applies a clip's sound effects and transitions to a chunk of its sound, in place:
// `frames` stereo samples starting at timeline time t. Preview and export both
// use it. `state` lasts as long as the clip plays, for anything needing memory.
function mixClipSound(c, s, frames, t, state) {
  applySoundEffects(clipEffects(c, 'audio'), s, frames, c.in + (t - c.start), state);
  // Worked out every 256 samples.
  for (let i = 0; i < frames; i += 256) {
    const g = transitionMix(c, t + i / AUDIO_RATE);
    for (let j = i; j < Math.min(frames, i + 256); j++) { s[2 * j] *= g; s[2 * j + 1] *= g; }
  }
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
    if (end <= t || !tl.clips.includes(c)) { a.player.stop(); prog.audio.delete(id); continue; }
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

// ---------- Picture ----------

function drawLayers(layers) {
  composite(layers.map((l) => {
    const v = prog.video.get(l.clip.id);
    return { ...l, canvas: v && layerCanvas(v.key) };
  }));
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
  if (!prog.gain) { prog.gain = audioCtx.createGain(); prog.gain.connect(audioCtx.destination); }
  stopAll();
  const first = layersAt(t);
  for (const l of first) startVideo(l.clip, t);
  for (const c of tl.clips) if (hasSound(c) && visibleFrom(c) <= t && visibleTo(c) > t) startAudio(c, t);
  // True once a clip's first sound is decoded; it is kept for progPump.
  const soundReady = (a) => {
    a.head ||= a.player.readAudio(AUDIO_RATE / 4);
    if (!a.head.length) a.head = null;
    return a.head || a.player.ended();
  };
  // Wait for the first pictures and sound, so both are there from the start.
  const t0 = performance.now();
  while (performance.now() - t0 < 1500 && (first.some((l) => !prog.video.get(l.clip.id).player.videoReady()) || ![...prog.audio.values()].every(soundReady))) {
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
  for (const l of layers) {
    const v = startVideo(l.clip, t);
    const f = v.player.frameAt(srcTime(l.clip, t));
    if (f) putFrame(v.key, f);
  }
  drawLayers(layers);
  for (const l of layersAt(t + PREROLL)) startVideo(l.clip, t + PREROLL);
  for (const [id, v] of prog.video) {
    if (!tl.clips.includes(v.clip) || visibleTo(v.clip) < t - 0.05 || visibleFrom(v.clip) > t + PREROLL + 0.05) { v.player.stop(); prog.video.delete(id); }
  }
  renderPlayhead();
  followPlayhead();
  refreshTransport();
  if (t >= tlDuration()) progPause();
}

// Paused: decode the exact frames under the playhead and layer them.
// One render at a time; the newest request wins.
const stillPlayers = new Map(); // media path + size -> player
const exactProg = { busy: false, again: false, shown: null };
async function showProgramExact() {
  if (view.mode !== 'timeline' || prog.playing) return;
  if (exactProg.busy) { exactProg.again = true; return; }
  exactProg.busy = true;
  do {
    exactProg.again = false;
    const t = tl.playhead;
    const layers = layersAt(t);
    const frames = await Promise.all(layers.map(async (l) => {
      const c = l.clip;
      const key = `${c.m.path}|${prog.size.w}x${prog.size.h}`;
      if (!stillPlayers.has(key)) stillPlayers.set(key, makePlayer(c.m, prog.size, { audio: false }));
      try {
        return await stillPlayers.get(key).exactFrame(Math.floor(srcTime(c, t) * mediaFps(c.m) + 1e-6));
      } catch (e) {
        setStatus(`Could not decode frame: ${e.message}`);
        return null;
      }
    }));
    if (!exactProg.again && !prog.playing && view.mode === 'timeline') {
      const shown = layers.map((l, i) => ({ ...l, canvas: frames[i] ? putFrame(`still${i}`, frames[i]) : null }));
      exactProg.shown = { t, canvases: new Map(shown.map((l) => [l.clip.id, l.canvas])) };
      composite(shown);
    }
  } while (exactProg.again);
  exactProg.busy = false;
}

// Redraws the frame on screen after a change to how clips look, without
// decoding again, so controls can be dragged smoothly.
function redrawProgram() {
  if (prog.playing || view.mode !== 'timeline') return;
  const s = exactProg.shown;
  const layers = layersAt(tl.playhead);
  if (!s || s.t !== tl.playhead || layers.some((l) => !s.canvases.has(l.clip.id))) { showProgramExact(); return; }
  composite(layers.map((l) => ({ ...l, canvas: s.canvases.get(l.clip.id) })));
}

function programSeek(t) {
  if (prog.playing) progPause();
  tl.playhead = Math.max(0, t);
  renderPlayhead();
  refreshTransport();
  showProgramExact();
}

// After an edit: what's on screen may have changed.
function programEdited() {
  if (prog.playing) { progPause(); return; }
  if (view.mode === 'timeline') {
    viewerShow(tl.clips.length ? 'video' : '', 'Drag clips onto the timeline');
    showProgramExact();
  }
  refreshTransport();
}

function programResize() {
  prog.size = progSize();
  stillPlayers.clear();
  if (view.mode === 'timeline') { sizeCanvas(prog.size.w, prog.size.h); programEdited(); }
}

view.modes.timeline = {
  play: progPlay,
  pause: progPause,
  toggle: () => (prog.playing ? progPause() : progPlay()),
  playing: () => prog.playing,
  seek: (t) => programSeek(snapFrame(t)),
  step: (n) => programSeek(snapFrame(tl.playhead + n * frameDur())),
  time: () => tl.playhead,
  duration: tlDuration,
  fps: () => project.fps,
  tick: progTick,
  markIn: () => { tl.markIn = snapFrame(tl.playhead); if (tl.markOut !== null && tl.markOut <= tl.markIn) tl.markOut = null; renderRuler(); },
  markOut: () => { tl.markOut = snapFrame(tl.playhead); if (tl.markIn !== null && tl.markIn >= tl.markOut) tl.markIn = null; renderRuler(); },
  clearMarks: () => { tl.markIn = null; tl.markOut = null; renderRuler(); },
  enter: () => {
    sizeCanvas(prog.size.w, prog.size.h);
    $('clip-info').textContent = `${project.w}×${project.h} · ${project.fps} fps`;
    programEdited();
  },
};

prog.size = progSize();
