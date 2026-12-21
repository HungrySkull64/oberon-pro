'use strict';
// Shared helpers, constants and project settings for the editor window. The
// window's scripts are classic scripts loaded in order by index.html and share
// one global scope.
const $ = (id) => document.getElementById(id);
const wc = window.wavecut;

const VIDEO = /\.(mp4|mov|m4v|mkv|webm|avi|wmv|mts|m2ts|mpg|mpeg|3gp|flv)$/i;
const AUDIO = /\.(mp3|wav|flac|ogg|opus|m4a|aac|aif|aiff|wma)$/i;
const IMAGE = /\.(png|jpe?g|gif|webp|bmp)$/i;
const PRESETS = {
  '16:9': { w: 1920, h: 1080, cls: '' },
  '9:16': { w: 1080, h: 1920, cls: 'portrait' },
  '1:1': { w: 1080, h: 1080, cls: 'square' },
};
// Preview frames are decoded at most this size; the viewer scales them up.
const PREVIEW_MAX = { w: 1280, h: 720 };
const AUDIO_RATE = 48000;
const AUDIO_AHEAD = 0.5; // seconds of sound queued ahead of the speakers
const STILL_SECONDS = 5; // how long a picture lasts when dropped on the timeline

const project = { preset: '16:9', fps: 30, ...PRESETS['16:9'] };

function kindOf(p) {
  if (VIDEO.test(p)) return 'video';
  if (AUDIO.test(p)) return 'audio';
  if (IMAGE.test(p)) return 'image';
  return null;
}

function timecode(sec, fps = 30) {
  const r = Math.round(fps);
  const f = Math.floor(Math.max(0, sec || 0) * fps + 1e-6);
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

// One shared sound output for the whole window.
let audioCtx = null;
async function audioOut() {
  if (!audioCtx) audioCtx = new AudioContext({ sampleRate: AUDIO_RATE, latencyHint: 'interactive' });
  if (audioCtx.state !== 'running') await audioCtx.resume();
  return audioCtx;
}
// What the speakers are playing right now, in AudioContext time.
function heardTime() {
  return audioCtx.currentTime - (audioCtx.outputLatency || 0) - (audioCtx.baseLatency || 0);
}

// Schedules interleaved stereo samples to play at `when` (AudioContext time).
function scheduleSamples(samples, frames, when, gain, list) {
  const buf = audioCtx.createBuffer(2, frames, AUDIO_RATE);
  const l = buf.getChannelData(0);
  const r = buf.getChannelData(1);
  for (let i = 0; i < frames; i++) { l[i] = samples[2 * i]; r[i] = samples[2 * i + 1]; }
  const src = audioCtx.createBufferSource();
  src.buffer = buf;
  src.connect(gain || audioCtx.destination);
  src.start(when);
  src.onended = () => { const i = list.indexOf(src); if (i >= 0) list.splice(i, 1); };
  list.push(src);
}

function stopSources(list) {
  for (const s of list) { try { s.stop(); } catch { /* already stopped */ } }
  list.length = 0;
}

// A player for one media file at a given preview size (see preload.js).
function makePlayer(m, size, opts = {}) {
  const v = m.info && m.info.video;
  return wc.createPlayer({
    path: m.path,
    width: size.w,
    height: size.h,
    fpsNum: v ? v.fpsNum : project.fps,
    fpsDen: v ? v.fpsDen : 1,
    hasVideo: opts.video !== false && !!v,
    hasAudio: opts.audio !== false && !!(m.info && m.info.audio),
    still: m.kind === 'image',
    fine: !!opts.fine,
  });
}

function mediaFps(m) {
  const v = m.info && m.info.video;
  return v && m.kind !== 'image' ? v.fpsNum / v.fpsDen : project.fps;
}
