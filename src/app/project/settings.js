'use strict';
// A project's settings as plain sums: its size, frame rate and sound. No page
// elements here (test/settings.test.js). `project` (core/helpers.js) holds them:
// { preset, w, h, rate, fps, volume, mono, effects, kit, soundRate }.

// The shapes offered, as width to height. Any other size is 'custom'.
const SHAPES = {
  '16:9': { label: '16:9 Landscape', ratio: 16 / 9 },
  '9:16': { label: '9:16 Vertical', ratio: 9 / 16 },
  '1:1': { label: '1:1 Square', ratio: 1 },
  '4:5': { label: '4:5 Portrait', ratio: 4 / 5 },
  '4:3': { label: '4:3 Classic', ratio: 4 / 3 },
  '21:9': { label: '21:9 Cinema', ratio: 64 / 27 }, // what screens sold as 21:9 are
};
const PROJECT_SIZES = { 720: 'HD (720p)', 1080: 'Full HD (1080p)', 1440: '2K (1440p)', 2160: '4K (2160p)' };
const SOUND_RATES = { 48000: '48 kHz (video)', 44100: '44.1 kHz (music)' };
const VOLUME_RANGE = [-30, 12]; // decibels
const SIDE_RANGE = [64, 7680]; // pixels

const PROJECT_PRESETS = [
  { label: 'TikTok, Reels, Shorts', set: { w: 1080, h: 1920, rate: '30/1' } },
  { label: 'YouTube 1080p', set: { w: 1920, h: 1080, rate: '30/1' } },
  { label: 'YouTube 4K', set: { w: 3840, h: 2160, rate: '30/1' } },
  { label: 'Instagram post', set: { w: 1080, h: 1350, rate: '30/1' } },
  { label: 'Film look', set: { w: 1920, h: 1080, rate: '24/1' } },
  { label: 'Smooth 60', set: { w: 1920, h: 1080, rate: '60/1' } },
];

const within = (x, [a, b]) => Math.max(a, Math.min(b, x));
// Video needs even sides.
const goodSide = (n) => Math.round(within(n, SIDE_RANGE) / 2) * 2;

// The size of a shape whose short side is `short` pixels.
function shapeSize(shape, short) {
  const { ratio } = SHAPES[shape];
  return { w: goodSide(short * Math.max(1, ratio)), h: goodSide(short * Math.max(1, 1 / ratio)) };
}

// Which shape a size is, or 'custom'.
function shapeOf(w, h) {
  return Object.keys(SHAPES).find((k) => Math.abs(w / h / SHAPES[k].ratio - 1) < 0.005) || 'custom';
}

// Settings ready to use from what a file or the window gives. What is missing or
// makes no sense becomes the usual value. (The first project files had only a
// shape and no size.)
function readSettings(raw) {
  const s = raw || {};
  const given = Number.isFinite(s.w) && Number.isFinite(s.h) && s.w > 0 && s.h > 0;
  const { w, h } = given
    ? { w: goodSide(s.w), h: goodSide(s.h) }
    : shapeSize(Object.hasOwn(SHAPES, s.preset) ? s.preset : '16:9', 1080);
  const rate = Object.hasOwn(EXPORT_RATES, s.rate) ? s.rate : '30/1';
  return {
    preset: shapeOf(w, h),
    w,
    h,
    rate,
    fps: parseRate(rate).fps,
    volume: Number.isFinite(s.volume) ? within(s.volume, VOLUME_RANGE) : 0,
    mono: s.mono === true,
    effects: Array.isArray(s.effects) ? s.effects : [],
    kit: s.kit || null, // checked by readKit() when it comes from a file
    soundRate: Object.hasOwn(SOUND_RATES, s.soundRate) ? +s.soundRate : 48000,
  };
}

// The size and frame rate of a video, to make a project that matches it.
function settingsOfVideo({ width, height, fpsNum, fpsDen }) {
  const off = (rate) => Math.abs(parseRate(rate).fps - fpsNum / fpsDen);
  const rate = Object.keys(EXPORT_RATES).reduce((a, b) => (off(b) < off(a) ? b : a));
  return { w: goodSide(width), h: goodSide(height), rate };
}

// The frame in the units effects are set in: pixels of a 1080p project. A
// project of any other size shows the same edit, only with more or less detail.
function unitFrame({ w, h }) {
  const k = 1080 / Math.min(w, h);
  return { w: w * k, h: h * k };
}

// Puts clips on the frames of another frame rate. Clips that touch still do, and
// none gets shorter than a frame.
function refitClips(clips, fps) {
  const snap = (t) => Math.round(t * fps) / fps;
  const ends = new Map(); // track -> where its last clip ends now
  const inOrder = [...clips].sort((a, b) => a.start - b.start);
  for (const c of inOrder) {
    const end = snap(clipEnd(c));
    const start = Math.max(snap(c.start), ends.get(c.track) ?? 0);
    c.start = start;
    setLength(c, Math.max(end - start, 1 / fps));
    ends.set(c.track, snap(clipEnd(c)));
  }
}
