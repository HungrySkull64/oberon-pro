'use strict';
// The editor window: media bin, viewer and transport. Clips play on the Rust
// engine: it decodes frames and sound ahead, and this page owns the clock (the
// sound card's when there is sound) and draws whichever frame is due.
const $ = (id) => document.getElementById(id);
const wc = window.wavecut;

const VIDEO = /\.(mp4|mov|m4v|mkv|webm|avi|wmv|mts|m2ts|mpg|mpeg|3gp|flv)$/i;
const AUDIO = /\.(mp3|wav|flac|ogg|opus|m4a|aac|aif|aiff|wma)$/i;
const IMAGE = /\.(png|jpe?g|gif|webp)$/i;
const PRESETS = {
  '16:9': { w: 1920, h: 1080, cls: '' },
  '9:16': { w: 1080, h: 1920, cls: 'portrait' },
  '1:1': { w: 1080, h: 1080, cls: 'square' },
};
// Preview frames are decoded at most this size; the viewer scales them up.
const PREVIEW_MAX = { w: 1280, h: 720 };
const AUDIO_AHEAD = 0.4; // seconds of sound queued ahead of the speakers

const media = [];
let project = PRESETS['16:9'];

// ---------- Helpers ----------

function kindOf(p) {
  if (VIDEO.test(p)) return 'video';
  if (AUDIO.test(p)) return 'audio';
  if (IMAGE.test(p)) return 'image';
  return null;
}

function timecode(sec, fps = 30) {
  const r = Math.round(fps);
  const f = Math.floor((sec || 0) * fps + 1e-6);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(f / (3600 * r)))}:${pad(Math.floor(f / (60 * r)) % 60)}:${pad(Math.floor(f / r) % 60)}:${pad(f % r)}`;
}

function fileUrl(p) {
  return 'file:///' + p.replace(/\\/g, '/').replace(/^\/+/, '').split('/')
    .map((part, i) => (i === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part))).join('/');
}

function previewSize(w, h) {
  const s = Math.min(PREVIEW_MAX.w / w, PREVIEW_MAX.h / h, 1);
  const even = (n) => Math.max(2, Math.round((n * s) / 2) * 2);
  return { w: even(w), h: even(h) };
}

function setStatus(text) { $('engine').textContent = text; }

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

// ---------- Opening clips ----------

async function openClip(m) {
  pause();
  T.clip = null;
  $('scrub').classList.add('disabled');
  if (m.kind === 'image') {
    $('still').src = fileUrl(m.path);
    viewerMode('image');
    $('clip-info').textContent = m.name;
    return;
  }
  const info = m.info || (m.info = await wc.probe(m.path));
  const v = info.video;
  const fpsValue = v ? v.fpsNum / v.fpsDen : 30;
  const size = v ? previewSize(v.width, v.height) : { w: 2, h: 2 };
  canvas.width = size.w;
  canvas.height = size.h;
  const player = wc.createPlayer({
    path: m.path,
    width: size.w,
    height: size.h,
    fpsNum: v ? v.fpsNum : 30,
    fpsDen: v ? v.fpsDen : 1,
    hasVideo: !!v,
    hasAudio: !!info.audio,
  });
  T.clip = { info, fps: fpsValue, duration: info.duration || 0, player };
  T.time = 0;
  $('dur').textContent = timecode(T.clip.duration, fpsValue);
  $('scrub').classList.remove('disabled');
  showTime(0);
  if (v) {
    viewerMode('video');
    $('clip-info').textContent = `${v.width}×${v.height} · ${+fpsValue.toFixed(3)} fps · ${v.codec}${info.audio ? ` · ${info.audio.codec} audio` : ''}`;
    showExact(0);
  } else {
    viewerMode('audio-only');
    $('viewer-empty').textContent = 'Audio only';
    $('clip-info').textContent = `${info.audio.codec} · ${info.audio.sampleRate} Hz ${info.audio.channels}`;
  }
}

// ---------- Media bin ----------

function addMedia(paths) {
  for (const p of paths) {
    const kind = kindOf(p);
    if (!kind || media.some((m) => m.path === p)) continue;
    const m = { path: p, name: p.split(/[\\/]/).pop(), kind, info: null, error: null };
    media.push(m);
    if (kind !== 'image') {
      wc.probe(p).then((info) => { m.info = info; renderBin(); }, (e) => { m.error = e.message; renderBin(); });
    }
  }
  renderBin();
}

let selected = -1;
function renderBin() {
  const list = $('bin-list');
  list.replaceChildren();
  media.forEach((m, i) => {
    const li = document.createElement('li');
    const icon = document.createElement('span');
    icon.className = 'kind';
    icon.textContent = { video: '▣', audio: '♪', image: '◩' }[m.kind];
    const meta = document.createElement('span');
    meta.className = 'meta';
    if (m.error) { li.classList.add('bad'); meta.textContent = "can't read"; li.title = m.error; } else {
      li.title = m.path;
      if (m.info && m.info.duration) meta.textContent = timecode(m.info.duration).slice(3, 8);
    }
    li.append(icon, document.createTextNode(m.name), meta);
    li.classList.toggle('selected', i === selected);
    li.addEventListener('click', () => select(i));
    list.append(li);
  });
  $('bin').classList.toggle('has-media', media.length > 0);
}

async function select(i) {
  selected = i;
  renderBin();
  const m = media[i];
  if (m.error) return;
  try {
    await openClip(m);
  } catch (e) {
    m.error = e.message;
    renderBin();
    setStatus(`Could not open ${m.name}: ${e.message}`);
  }
}

async function importMedia() { addMedia(await wc.pickMedia()); }

// ---------- Input ----------

$('import').addEventListener('click', importMedia);
$('play').addEventListener('click', togglePlay);
$('back').addEventListener('click', () => step(-1));
$('fwd').addEventListener('click', () => step(1));

const scrub = $('scrub');
function scrubTo(e) {
  if (!T.clip || !T.clip.duration) return;
  const r = scrub.getBoundingClientRect();
  seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * T.clip.duration);
}
scrub.addEventListener('pointerdown', (e) => { scrub.setPointerCapture(e.pointerId); scrubTo(e); });
scrub.addEventListener('pointermove', (e) => { if (scrub.hasPointerCapture(e.pointerId)) scrubTo(e); });

let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('bin').classList.add('dragging'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('bin').classList.remove('dragging'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('bin').classList.remove('dragging');
  addMedia([...e.dataTransfer.files].map((f) => wc.pathForFile(f)).filter(Boolean));
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return;
  const k = e.key;
  if (k === ' ') { e.preventDefault(); togglePlay(); } else if (k === 'k' || k === 'K') pause();
  else if (k === 'l' || k === 'L') play();
  else if (k === 'ArrowLeft') { e.preventDefault(); step(e.shiftKey ? -Math.round(fps()) : -1); } else if (k === 'ArrowRight') { e.preventDefault(); step(e.shiftKey ? Math.round(fps()) : 1); } else if (k === 'Home') seek(0);
  else if (k === 'End' && T.clip) seek(lastFrame() / fps() + 1e-6);
  else if (e.ctrlKey && k.toLowerCase() === 'i') { e.preventDefault(); importMedia(); }
});

$('preset').addEventListener('change', (e) => {
  project = PRESETS[e.target.value];
  const mode = ['video', 'image', 'audio-only'].find((c) => $('frame').classList.contains(c));
  viewerMode(mode);
  $('format').textContent = `${project.w}×${project.h} · 30 fps`;
});

// Ruler: a label every 5 seconds at 20 px per second (the timeline arrives in step 3).
for (let s = 0; s <= 300; s += 5) {
  const t = document.createElement('span');
  t.style.left = `${s * 20}px`;
  t.textContent = timecode(s).slice(3, 8);
  $('ruler').append(t);
}

const info = wc.engineInfo();
setStatus(info.error ? `Engine not loaded: run "npm run engine" (${info.error})` : `Engine ${info.version}`);

// For tests and debugging from the dev tools.
window.__wavecut = { addMedia, select, play, pause, seek, step, state: T };
