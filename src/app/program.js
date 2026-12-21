'use strict';
// Timeline mode: plays the edit. Each clip gets its own engine players (one for
// picture, one for sound) started just before they're needed. The top video
// track wins where clips stack; all sound is mixed. The clock is the sound
// card's, so picture follows sound.

const prog = {
  playing: false,
  origin: 0, // timeline time when the clock started
  clockStart: 0, // AudioContext time when the clock started
  video: new Map(), // clip id -> { player, clip }
  audio: new Map(), // clip id -> { player, clip, next }  (next = timeline time of the next sample)
  sources: [],
  gain: null,
  shown: null, // id of the clip on screen, or 'black'
  token: 0,
  size: { w: 2, h: 2 },
};
const PREROLL = 0.6; // start the next clip's players this many seconds early

function progSize() { return previewSize(project.w, project.h); }
// Where in its media a clip is at timeline time t.
const srcTime = (c, t) => c.in + (t - c.start);

// The clip seen at time t: the highest video track with a clip there.
function videoClipAt(t) {
  for (const tr of TRACKS) {
    if (tr.kind !== 'video') continue;
    const c = tl.clips.find((x) => x.track === tr.id && x.start <= t + 1e-9 && clipEnd(x) > t + 1e-9);
    if (c) return c;
  }
  return null;
}

const hasSound = (c) => !!(c.m.info && c.m.info.audio);

function progClock() {
  if (!prog.playing) return tl.playhead;
  return prog.origin + Math.max(0, heardTime() - prog.clockStart);
}

function startVideo(c, t) {
  let v = prog.video.get(c.id);
  if (v) return v;
  const player = makePlayer(c.m, prog.size, { audio: false });
  player.start(srcTime(c, Math.max(t, c.start)));
  v = { player, clip: c };
  prog.video.set(c.id, v);
  return v;
}

function startAudio(c, t) {
  let a = prog.audio.get(c.id);
  if (a) return a;
  const from = Math.max(t, c.start);
  const player = makePlayer(c.m, { w: 2, h: 2 }, { video: false });
  player.start(srcTime(c, from));
  a = { player, clip: c, next: from };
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

// Queues sound for every clip that plays in the next AUDIO_AHEAD seconds.
function progPump(t) {
  const until = t + AUDIO_AHEAD;
  for (const c of tl.clips) {
    if (!hasSound(c) || clipEnd(c) <= t || c.start >= until + PREROLL) continue;
    // Muted where a higher video clip covers it? No: like most editors, all tracks' sound plays.
    startAudio(c, t);
  }
  for (const [id, a] of prog.audio) {
    const end = clipEnd(a.clip);
    if (a.next >= end - 1e-6) { a.player.stop(); prog.audio.delete(id); continue; }
    while (a.next < until && a.next < end) {
      const s = a.player.readAudio(AUDIO_RATE / 4);
      if (!s.length) {
        if (a.player.ended()) a.next = end;
        break;
      }
      let frames = s.length / 2;
      frames = Math.min(frames, Math.ceil((end - a.next) * AUDIO_RATE));
      const when = prog.clockStart + (a.next - prog.origin);
      if (when >= audioCtx.currentTime) scheduleSamples(s, frames, when, prog.gain, prog.sources);
      a.next += frames / AUDIO_RATE;
    }
  }
}

function showProgramFrameNow(t) {
  const c = videoClipAt(t);
  if (!c) { if (prog.shown !== 'black') { drawBlack(); prog.shown = 'black'; } return; }
  const v = startVideo(c, t);
  const f = v.player.frameAt(srcTime(c, t));
  if (f) { draw(f); prog.shown = c.id; }
}

async function progPlay() {
  if (prog.playing || !tl.clips.length) return;
  const token = ++prog.token;
  if (tl.playhead >= tlDuration() - frameDur()) tl.playhead = 0;
  const t = tl.playhead;
  await audioOut();
  if (!prog.gain) { prog.gain = audioCtx.createGain(); prog.gain.connect(audioCtx.destination); }
  stopAll();
  const c = videoClipAt(t);
  if (c) startVideo(c, t);
  for (const x of tl.clips) if (hasSound(x) && x.start <= t + PREROLL && clipEnd(x) > t) startAudio(x, t);
  // Wait for the first frame so the picture is there when sound starts.
  const t0 = performance.now();
  while (c && performance.now() - t0 < 1500 && !prog.video.get(c.id).player.videoReady()) {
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
  // Picture: the clip on top now, with the next one warming up.
  showProgramFrameNow(t);
  const next = videoClipAt(t + PREROLL);
  if (next) startVideo(next, t + PREROLL);
  for (const [id, v] of prog.video) {
    if (clipEnd(v.clip) < t - 0.05 || v.clip.start > t + PREROLL + 0.05) { v.player.stop(); prog.video.delete(id); }
  }
  renderPlayhead();
  followPlayhead();
  refreshTransport();
  if (t >= tlDuration()) progPause();
}

// Paused: show the exact frame under the playhead.
const stillPlayers = new Map(); // media path -> player at the program size
function showProgramExact() {
  if (view.mode !== 'timeline') return;
  const t = tl.playhead;
  const c = videoClipAt(t);
  if (!c) { drawBlack(); prog.shown = 'black'; return; }
  const key = `${c.m.path}|${prog.size.w}x${prog.size.h}`;
  if (!stillPlayers.has(key)) stillPlayers.set(key, makePlayer(c.m, prog.size, { audio: false }));
  const fps = mediaFps(c.m);
  requestExact(stillPlayers.get(key), Math.floor(srcTime(c, t) * fps + 1e-6), (f) => {
    if (!prog.playing && view.mode === 'timeline') { if (f) draw(f); else drawBlack(); }
  });
}

function programSeek(t) {
  const playing = prog.playing;
  if (playing) progPause();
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
  enter: () => {
    sizeCanvas(prog.size.w, prog.size.h);
    $('clip-info').textContent = `${project.w}×${project.h} · ${project.fps} fps`;
    programEdited();
  },
};

prog.size = progSize();
