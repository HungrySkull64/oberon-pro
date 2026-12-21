'use strict';
// The viewer and transport: one clip on the Rust engine. The engine decodes
// frames and sound ahead; this owns the clock (the sound card's when there is
// sound) and draws whichever frame is due.
// ---------- Viewer ----------

const canvas = $('canvas');
const ctx2d = canvas.getContext('2d', { alpha: false, desynchronized: true });

function draw(frame) {
  const px = new Uint8ClampedArray(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength);
  ctx2d.putImageData(new ImageData(px, canvas.width, canvas.height), 0, 0);
}

function viewerMode(mode) {
  $('frame').className = `frame ${project.cls} ${mode || ''}`;
}

// ---------- Transport: one clip on the engine ----------

const T = {
  clip: null, // { info, fps, duration, player }
  playing: false,
  time: 0, // playhead, seconds
  shownIndex: -1,
  audio: null, // AudioContext, made on first play
  sources: [],
  nextAudio: 0, // when the next sound chunk starts, in AudioContext time
  clockStart: 0, // AudioContext (or performance) time the playhead was `origin`
  origin: 0,
  wantFrame: null, // exact frame waiting to be decoded (latest wins)
  busy: false,
  startToken: 0,
};

function fps() { return T.clip ? T.clip.fps : 30; }
function frameOf(t) { return Math.floor(t * fps() + 1e-6); }
function lastFrame() { return T.clip && T.clip.duration ? Math.max(0, Math.ceil(T.clip.duration * fps()) - 1) : Infinity; }

function clock() {
  if (!T.playing) return T.time;
  if (T.clip.info.audio) {
    const heard = T.audio.currentTime - (T.audio.outputLatency || 0) - (T.audio.baseLatency || 0);
    return T.origin + Math.max(0, heard - T.clockStart);
  }
  return T.origin + (performance.now() - T.clockStart) / 1000;
}

function showTime(t) {
  $('tc').textContent = timecode(t, fps());
  const d = T.clip && T.clip.duration;
  const pct = d ? Math.min(100, (t / d) * 100) : 0;
  $('scrub-fill').style.width = `${pct}%`;
  $('scrub-handle').style.left = `${pct}%`;
}

function pumpAudio() {
  if (!T.playing || !T.clip.info.audio) return;
  const ac = T.audio;
  if (T.nextAudio < ac.currentTime) T.nextAudio = ac.currentTime + 0.02; // fell behind: resync
  while (T.nextAudio - ac.currentTime < AUDIO_AHEAD) {
    const s = T.clip.player.readAudio(48000 * 2 / 4);
    if (!s.length) break;
    const n = s.length / 2;
    const buf = ac.createBuffer(2, n, 48000);
    const l = buf.getChannelData(0);
    const r = buf.getChannelData(1);
    for (let i = 0; i < n; i++) { l[i] = s[2 * i]; r[i] = s[2 * i + 1]; }
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(ac.destination);
    src.start(T.nextAudio);
    src.onended = () => { T.sources = T.sources.filter((x) => x !== src); };
    T.sources.push(src);
    T.nextAudio += n / 48000;
  }
}

async function play() {
  if (!T.clip || T.playing) return;
  const token = ++T.startToken;
  if (T.clip.duration && T.time >= T.clip.duration - 1 / fps()) T.time = 0;
  const p = T.clip.player;
  p.start(T.time);
  if (T.clip.info.audio && !T.audio) T.audio = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  if (T.audio) await T.audio.resume();
  // Start the clock only once the first frame and some sound are ready.
  const t0 = performance.now();
  let primed = [];
  while (performance.now() - t0 < 1500) {
    if (token !== T.startToken) return;
    if (T.clip.info.audio && primed.length < 4800) {
      const s = p.readAudio(9600);
      if (s.length) primed = primed.concat(Array.from(s));
    }
    if (p.videoReady() && (!T.clip.info.audio || primed.length >= 4800 || p.ended())) break;
    await new Promise((r) => setTimeout(r, 4));
  }
  if (token !== T.startToken) return;
  T.playing = true;
  T.origin = T.time;
  $('play').textContent = '❚❚';
  if (T.clip.info.audio) {
    T.nextAudio = T.audio.currentTime + 0.03;
    T.clockStart = T.nextAudio;
    if (primed.length) {
      // Play the sound we read while waiting.
      const n = primed.length / 2;
      const buf = T.audio.createBuffer(2, n, 48000);
      const l = buf.getChannelData(0);
      const r = buf.getChannelData(1);
      for (let i = 0; i < n; i++) { l[i] = primed[2 * i]; r[i] = primed[2 * i + 1]; }
      const src = T.audio.createBufferSource();
      src.buffer = buf;
      src.connect(T.audio.destination);
      src.start(T.nextAudio);
      T.sources.push(src);
      T.nextAudio += n / 48000;
    }
    pumpAudio();
  } else {
    T.clockStart = performance.now();
  }
}

function pause() {
  T.startToken++;
  if (!T.clip) return;
  if (T.playing) T.time = Math.min(clock(), T.clip.duration || Infinity);
  T.playing = false;
  for (const s of T.sources) { try { s.stop(); } catch { /* already stopped */ } }
  T.sources = [];
  T.clip.player.stop();
  $('play').textContent = '▶';
  showTime(T.time);
}

function togglePlay() { if (T.playing) pause(); else play(); }

// Exact frames for scrubbing and stepping: one decode at a time, newest request wins.
async function showExact(index) {
  if (!T.clip || !T.clip.info.video) return;
  T.wantFrame = Math.max(0, Math.min(index, lastFrame()));
  if (T.busy) return;
  T.busy = true;
  while (T.wantFrame !== null) {
    const want = T.wantFrame;
    T.wantFrame = null;
    try {
      const f = await T.clip.player.exactFrame(want);
      if (f && !T.playing) { draw(f); T.shownIndex = f.index; }
    } catch (e) {
      setStatus(`Could not decode frame: ${e.message}`);
    }
  }
  T.busy = false;
}

function seek(t) {
  if (!T.clip) return;
  if (T.playing) pause();
  T.time = Math.max(0, Math.min(t, T.clip.duration || t));
  showTime(T.time);
  showExact(frameOf(T.time));
}

function step(frames) {
  if (!T.clip) return;
  if (T.playing) pause();
  const target = Math.max(0, Math.min(frameOf(T.time) + frames, lastFrame()));
  seek(target / fps() + 1e-6);
}

function tick() {
  requestAnimationFrame(tick);
  if (!T.playing) return;
  pumpAudio();
  const t = clock();
  const f = T.clip.player.frameAt(t);
  if (f) { draw(f); T.shownIndex = f.index; }
  showTime(t);
  const end = T.clip.duration || Infinity;
  if (t >= end || (T.clip.player.ended() && (!T.clip.info.audio || T.audio.currentTime > T.nextAudio))) {
    pause();
    T.time = Math.min(t, end);
    showTime(T.time);
  }
}
requestAnimationFrame(tick);
