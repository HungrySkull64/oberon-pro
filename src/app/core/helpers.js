'use strict';
// What every other script in the window builds on: finding page elements, kinds
// of media, project settings, and small sums. The window's scripts are classic
// scripts, loaded in the order index.html lists them, sharing one global scope.
const $ = (id) => document.getElementById(id);

const wc = window.wavecut;

// A new page element.
const make = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};

// What a screen reader calls an element that shows only a sign, or no words at all.
const sayAs = (el, name) => {
  if (el.getAttribute('aria-label') !== name) el.setAttribute('aria-label', name);
  return el;
};

// Shows an on/off button as on or off, to the eye and to a screen reader.
const showPressed = (el, on) => {
  el.classList.toggle('on', !!on);
  el.setAttribute('aria-pressed', !!on);
  return el;
};

// Fills a drop-down list: options is { value: name } or { value: { label } }.
function fillSelect(id, options, value) {
  $(id).replaceChildren(...Object.entries(options).map(([v, o]) => new Option(o.label || o, v)));
  $(id).value = value;
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// What went wrong, without what Electron puts in front when it comes from the app process.
const errorText = (e) => String(e.message || e).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');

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
  effects: [], // on the whole mix (mixer/strips.js), and those only a newer app knows
  unknownEffects: [],
  soundRate: 48000, // of exported files; the app itself always mixes at AUDIO_RATE
};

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
  if (isSequence(m)) return sequencePlayer(m, size, opts);
  const v = m.info && m.info.video;
  return wc.createPlayer({
    // A lighter copy has no sound.
    path: opts.audio === false ? pictureFile(m, opts.fine) : m.path,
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
