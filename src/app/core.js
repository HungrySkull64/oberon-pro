'use strict';
// Shared helpers and constants for the editor window. The window's scripts are
// classic scripts loaded in order by index.html and share one global scope.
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
