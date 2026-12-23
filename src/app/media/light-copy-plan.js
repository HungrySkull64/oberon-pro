'use strict';
// Which videos get a light copy (light-copies.js), and what the preview reads
// instead of the original. No page elements here.

// More than a full HD video at 60 pictures a second is heavy: 4K, mostly.
const HEAVY_PIXELS = 1920 * 1080 * 65; // a second
const LIGHT_LONGEST = 1920; // copies are no bigger (src/main/light-copy-maker.js)

// Not see-through video: the copies aren't.
function isHeavy(m) {
  const v = m.info && m.info.video;
  if (!v || m.kind !== 'video' || !(m.info.duration > 0) || SEE_THROUGH.has(v.codec)) return false;
  return Math.max(v.width, v.height) > LIGHT_LONGEST && (v.width * v.height * v.fpsNum) / v.fpsDen > HEAVY_PIXELS;
}

// The next one to make a copy of: those in the edit first. m.light is what is known
// of its copy: { file } once there, { made: 0..1 } on the way, { failed } if it can't be.
function nextToLighten(items, edited) {
  const waiting = items.filter((m) => !m.missing && !m.light && isHeavy(m));
  return waiting.find((m) => edited.has(m)) || waiting[0] || null;
}

// The file to take pictures from. fine: at their best, as exports need them.
const pictureFile = (m, fine = false) => (!fine && m.light && m.light.file) || m.path;
