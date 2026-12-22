'use strict';
// What every other script in the window builds on: finding page elements, kinds
// of media, project settings, and small sums. The window's scripts are classic
// scripts, loaded in the order index.html lists them, sharing one global scope.
// Shared helpers, constants and project settings for the editor window. The
// window's scripts are classic scripts loaded in order by index.html and share
// one global scope.
const $ = (id) => document.getElementById(id);

const wc = window.wavecut;

const VIDEO = /\.(mp4|mov|m4v|mkv|webm|avi|wmv|mts|m2ts|mpg|mpeg|3gp|flv)$/i;
const AUDIO = /\.(mp3|wav|flac|ogg|opus|m4a|aac|aif|aiff|wma)$/i;
const IMAGE = /\.(png|jpe?g|gif|webp|bmp)$/i;

// Preview frames are decoded at most this size; the viewer scales them up.
const PREVIEW_MAX = { w: 1280, h: 720 };

const STILL_SECONDS = 5; // how long a picture lasts when dropped on the timeline

// What the project is made in (see project/settings.js).
const project = {
  preset: '16:9',
  w: 1920,
  h: 1080,
  rate: '30/1',
  fps: 30,
  volume: 0, // of the whole edit, in decibels
  mono: false,
  soundRate: 48000, // of exported files; the app itself always mixes at AUDIO_RATE
};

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
  return (
    'file:///' +
    p
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .split('/')
      .map((part, i) => (i === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part)))
      .join('/')
  );
}

function previewSize(w, h) {
  const s = Math.min(PREVIEW_MAX.w / w, PREVIEW_MAX.h / h, 1);
  const even = (n) => Math.max(2, Math.round((n * s) / 2) * 2);
  return { w: even(w), h: even(h) };
}

function setStatus(text) {
  $('engine').textContent = text;
}

function setStatusHint(text) {
  const h = $('hint');
  h.textContent = text;
  h.classList.remove('flash');
  void h.offsetWidth; // restart the animation
  h.classList.add('flash');
}

// Wraps slow work that only matters for the latest call: it runs one at a time,
// and calls made meanwhile become a single run afterwards.
function newestWins(job) {
  let busy = false;
  let again = false;
  return async () => {
    again = true;
    if (busy) return;
    busy = true;
    try {
      while (again) {
        again = false;
        await job();
      }
    } finally {
      busy = false;
    }
  };
}

// While a window like Export is open, nothing behind it can be clicked, tabbed to
// or edited.
function blockBehind(el, on) {
  for (const x of document.body.children) if (x !== el) x.inert = on;
}

// A player for one media file at a given preview size (see preload.js).
function makePlayer(m, size, opts = {}) {
  const v = m.info && m.info.video;
  return wc.createPlayer({
    path: m.path,
    width: size.w,
    height: size.h,
    fpsNum: v ? v.fpsNum : 30,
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
