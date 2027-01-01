'use strict';
// What every other script in the window builds on: finding page elements, kinds
// of media, project settings, and small sums. The window's scripts are classic
// scripts, loaded in the order index.html lists them, sharing one global scope.
const $ = (id) => document.getElementById(id);

const ob = window.oberon;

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

// Asks for files, or null if none was picked. `how`: what to set on the file input.
const askForFiles = (how) =>
  new Promise((done) => {
    const input = Object.assign(make('input'), { type: 'file', ...how });
    input.addEventListener('cancel', () => done(null));
    input.addEventListener('change', () => done([...input.files]));
    input.click();
  });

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
  kit: null, // the style kit it uses (style-kit/kit.js)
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

// Wraps work that many calls ask for: the first does it at once, and those that come within
// `ms` of the last time become a single one when that is over.
function atMostEvery(ms, job) {
  let resting = false;
  let asked = false;
  const run = () => {
    asked = false;
    resting = true;
    setTimeout(() => {
      resting = false;
      if (asked) run();
    }, ms);
    job();
  };
  return () => {
    asked = true;
    if (!resting) run();
  };
}

// While a window like Export is open, nothing behind it can be clicked, tabbed to
// or edited. One can open over another: when it closes, the other is in front again.
const inFront = [];
function blockBehind(el, on) {
  if (inFront.includes(el)) inFront.splice(inFront.indexOf(el), 1);
  if (on) inFront.push(el);
  const front = inFront.at(-1);
  for (const x of document.body.children) x.inert = !!front && x !== front;
}

// Whether media m has more than 8 bits a color, as 10-bit cameras record it.
const isDeep = (m) => (m.info?.video?.depth || 8) > 8;

// Deep pictures are kept as 16-bit floats from the file through the effects to an export
// that has room for them. A canvas is either kind from the start; `deep` on it says which.
const DEEP_PIXELS = { pixelFormat: 'rgba-float16' };
function context2d(canvas, deep = false, more = {}) {
  canvas.deep = deep;
  return canvas.getContext('2d', { ...more, colorType: deep ? 'float16' : 'unorm8' });
}

const isDeepFrame = ({ data }, { width, height }) => data.byteLength === width * height * 8;

// Puts a decoded frame on a canvas of its size.
function putPixels(g, frame) {
  const { width, height } = g.canvas;
  const { buffer, byteOffset, byteLength } = frame.data;
  const picture = isDeepFrame(frame, g.canvas)
    ? new ImageData(new Float16Array(buffer, byteOffset, byteLength / 2), width, height, DEEP_PIXELS)
    : new ImageData(new Uint8ClampedArray(buffer, byteOffset, byteLength), width, height);
  g.putImageData(picture, 0, 0);
}

// A player for one media file at a given preview size (see preload.js).
function makePlayer(m, size, opts = {}) {
  if (isSequence(m)) return sequencePlayer(m, size, opts);
  const v = m.info && m.info.video;
  const player = ob.createPlayer({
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
    deep: isDeep(m),
    fullRange: !!v?.fullRange,
  });
  return opts.fine ? player : goesOnWithout(player);
}

// While editing, a file that can't be opened leaves its place empty and the rest plays on.
// A finished video must not do without.
function goesOnWithout(player) {
  let isOut = false;
  const tried =
    (start) =>
    (...how) => {
      isOut = false;
      try {
        start(...how);
      } catch {
        isOut = true;
        lookForGone();
      }
    };
  return {
    ...player,
    start: tried(player.start),
    startSmooth: tried(player.startSmooth),
    ended: () => isOut || player.ended(),
  };
}

function mediaFps(m) {
  const v = m.info && m.info.video;
  return v && m.kind !== 'image' ? v.fpsNum / v.fpsDen : project.fps;
}
