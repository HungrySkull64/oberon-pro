'use strict';
// Export's choices and sums, with nothing about the window in them, so they can
// be tested on their own (test/export.test.js).

// `deep`: keeps 10 bits a color. `codec`: the engine's name for it, where that is another.
const EXPORT_FORMATS = {
  h264: { label: 'MP4 · H.264 (plays everywhere)', ext: 'mp4', video: true, quality: true, card: true },
  hevc: { label: 'MP4 · HEVC (smaller file, slower)', ext: 'mp4', video: true, quality: true, card: true },
  hevc10: {
    ...{ label: 'MP4 · HEVC 10-bit (smoothest colors, newer devices)', ext: 'mp4', video: true, quality: true },
    ...{ card: true, codec: 'hevc', deep: true },
  },
  prores: { label: 'MOV · ProRes 10-bit (for more editing, huge)', ext: 'mov', video: true, deep: true },
  mp3: { label: 'MP3 (sound only)', ext: 'mp3', quality: true },
  wav: { label: 'WAV (sound only, uncompressed)', ext: 'wav' },
};
// The picture's short side, or the project's own size: 1080 is 1920×1080, 1080×1920 or 1080×1080.
const EXPORT_SIZES = { 720: '720p', 1080: '1080p', 1440: '1440p', 2160: '4K', project: 'Same as project' };
const EXPORT_RATES = {
  '24000/1001': '23.976 fps',
  '24/1': '24 fps',
  '25/1': '25 fps',
  '30000/1001': '29.97 fps',
  '30/1': '30 fps',
  '50/1': '50 fps',
  '60000/1001': '59.94 fps',
  '60/1': '60 fps',
};
const EXPORT_QUALITIES = { small: 'Small file', high: 'High', best: 'Best' };
const EXPORT_ENCODERS = { card: 'Graphics card if it can (faster)', processor: 'Processor (smaller file)' };
const ENCODER_NAMES = {
  processor: 'the processor',
  nvidia: 'your NVIDIA card',
  amd: 'your AMD graphics',
  intel: 'your Intel graphics',
  apple: "your Mac's video chip",
};
const EXPORT_PRESETS = [
  {
    id: 'social',
    label: 'TikTok, Reels, Shorts',
    set: { format: 'h264', size: '1080', rate: 'project', quality: 'high' },
  },
  { id: 'youtube', label: 'YouTube', set: { format: 'h264', size: 'project', rate: 'project', quality: 'best' } },
  { id: 'small', label: 'Small file', set: { format: 'h264', size: '720', rate: 'project', quality: 'small' } },
  { id: 'master', label: 'Master', set: { format: 'prores', size: 'project', rate: 'project', quality: 'best' } },
];
const EXPORT_MAX_LAYER = 3840 * 2160; // most pixels a clip is decoded at when enlarged

const evenSize = (n) => Math.max(2, Math.round(n / 2) * 2);

// The picture size for a project's shape and one of EXPORT_SIZES.
function exportSize(projectW, projectH, size) {
  const shortSide = size === 'project' ? Math.min(projectW, projectH) : +size;
  const k = shortSide / Math.min(projectW, projectH);
  return { w: evenSize(projectW * k), h: evenSize(projectH * k) };
}

// The size to decode a clip at. Clips are fitted inside the frame, so one that is
// enlarged (a wide clip filling a vertical video) is decoded bigger, up to
// its own real size, instead of being blown up from a small picture.
function exportLayerSize(out, mediaW, mediaH, zoom) {
  const fit = Math.min(out.w / mediaW, out.h / mediaH);
  const most = Math.sqrt(EXPORT_MAX_LAYER / (out.w * out.h));
  const k = Math.max(1, Math.min(zoom, 1 / fit, most));
  return { w: evenSize(out.w * k), h: evenSize(out.h * k) };
}

// The part of a timeline `end` seconds long to export: all of it, or from In to
// Out. A missing mark means the timeline's own start or end.
function exportPart(range, markIn, markOut, end) {
  if (range !== 'marks') return { from: 0, to: end };
  return { from: Math.min(markIn ?? 0, end), to: Math.min(markOut ?? end, end) };
}

function parseRate(text) {
  const [num, den] = text.split('/').map(Number);
  return { num, den, fps: num / den };
}

// How many frames cover `seconds`, always at least one.
function frameCount(seconds, rate) {
  return Math.max(1, Math.round((seconds * rate.num) / rate.den - 1e-6));
}

// "about 2 min left", or '' while it's too early to say.
function timeLeft(elapsed, done) {
  if (elapsed < 2 || done <= 0.01) return '';
  const s = (elapsed / done) * (1 - done);
  if (s < 5) return 'almost done';
  if (s < 60) return `about ${Math.ceil(s / 5) * 5} s left`;
  if (s < 3600) return `about ${Math.round(s / 60)} min left`;
  return `about ${(s / 3600).toFixed(1)} h left`;
}

// "12 s with your NVIDIA card".
function madeText(seconds, encoder) {
  const s = Math.max(1, Math.round(seconds));
  const time = s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
  return encoder ? `${time} with ${ENCODER_NAMES[encoder]}` : time;
}
