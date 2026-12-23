'use strict';
// Looking through clips for a social clip: small pictures taken all the way through each,
// for finding its best parts (moments.js) and for showing the clip before it is made
// (preview.js). They are kept until the app closes, so opening the window again is quick.

const GLIMPSES = {
  perSecond: 4,
  most: 480, // pictures of one clip
  longest: 640, // pixels
  quickFrom: 90, // seconds; longer clips only show their keyframes, which is much faster
  batch: [4, 8], // runs made at the same time, and pictures in each
};
const FACT_SIZE = [48, 27]; // pixels a picture is judged at

// file path -> { rate, pictures (JPEG bytes, or canvases for a photo), scores, jumps }
const glimpses = new Map();
const glimpsesOf = (m) => glimpses.get(m.path) || null;

// Settles once clip m has been looked through; `going()` turns false when that is no
// longer wanted. What can't be read is taken as it is, unseen.
async function lookThrough(m, going) {
  if (glimpses.has(m.path)) return;
  const taken = m.kind === 'image' ? await photoGlimpse(m) : await videoGlimpses(m, going);
  if (!taken || !going()) return;
  const facts = await factsOf(taken.pictures, going);
  if (!facts) return;
  const loud = facts.map((f, i) => loudAround(m, i / taken.rate, 1 / taken.rate));
  glimpses.set(m.path, { ...taken, ...scorePictures(facts, loud) });
}

async function photoGlimpse(m) {
  const { width, height } = m.info.video;
  const k = Math.min(1, 1280 / Math.max(width, height));
  const size = { w: evenSize(width * k), h: evenSize(height * k) };
  const frame = await makePlayer(m, size, { audio: false })
    .exactFrame(0)
    .catch(() => null);
  return { rate: 1, pictures: frame ? [frameCanvas(frame, size)] : [] };
}

async function videoGlimpses(m, going) {
  const length = mediaLength(m);
  const { width, height } = m.info.video;
  const options = { path: pictureFile(m), longest: Math.min(GLIMPSES.longest, Math.max(width, height)) };
  if (length <= GLIMPSES.quickFrom) {
    const count = Math.ceil(length * GLIMPSES.perSecond);
    const rate = { fpsNum: GLIMPSES.perSecond, fpsDen: 1 };
    const pictures = await wc.strip({ ...options, ...rate }, 0, count).catch(() => []);
    return { rate: GLIMPSES.perSecond, pictures };
  }
  const step = Math.max(1, Math.ceil(length / GLIMPSES.most)); // whole seconds
  const count = Math.floor(length / step);
  const [runs, run] = GLIMPSES.batch;
  const pictures = [];
  while (pictures.length < count) {
    if (!going()) return null;
    const at = Array.from({ length: runs }, (_, i) => pictures.length + i * run).filter((n) => n < count);
    const made = await wc.overview({ ...options, fpsNum: 1, fpsDen: step }, at, run).catch(() => []);
    for (let i = 0; i < at.length * run; i++) pictures.push(made[i]);
  }
  return { rate: 1 / step, pictures: pictures.slice(0, count) };
}

const NO_FACTS = { light: 0, detail: 0, change: 0, grey: null };

async function factsOf(pictures, going) {
  const [w, h] = FACT_SIZE;
  const g = sized(w, h).getContext('2d', { willReadFrequently: true });
  const facts = [];
  for (const p of pictures) {
    if (!going()) return null;
    const picture = await openGlimpse(p, { resizeWidth: w, resizeHeight: h });
    if (picture) g.drawImage(picture, 0, 0, w, h);
    facts.push(picture ? pictureFacts(g.getImageData(0, 0, w, h).data, w, facts.at(-1)?.grey) : NO_FACTS);
  }
  return facts;
}

// The loudest moment in `len` seconds of a clip from media time t on.
function loudAround(m, t, len) {
  let most = 0;
  if (m.peaks)
    for (let i = Math.floor(t * WAVE_PER_SECOND); i < (t + len) * WAVE_PER_SECOND; i++)
      most = Math.max(most, m.peaks[i] || 0);
  return most;
}

// A picture ready to draw, or null.
async function openGlimpse(p, size) {
  if (!p || p.byteLength === 0) return null;
  if (p instanceof HTMLCanvasElement) return p;
  return createImageBitmap(new Blob([p], { type: 'image/jpeg' }), size).catch(() => null);
}

// The picture nearest before media time t; the small one from Media until there are any.
async function glimpseAt(m, t) {
  const seen = glimpsesOf(m);
  if (!seen) return m.thumb || null;
  const i = Math.max(0, Math.min(seen.pictures.length - 1, Math.floor(t * seen.rate + 1e-6)));
  return (await openGlimpse(seen.pictures[i])) || m.thumb || null;
}
