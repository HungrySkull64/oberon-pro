'use strict';
// Rendering the timeline to a file. Every frame is drawn by the preview's own
// code (layersAt, composite, mixClipSound), only at full size and never in a
// hurry: each picture is waited for, so nothing is skipped however slow the
// computer. First all the sound is mixed to a temporary file, then the pictures
// go to the engine's Exporter one by one.

const RENDER_SOUND_CHUNK = AUDIO_RATE / 2; // sample frames mixed at a time
const RENDER_SOUND_SHARE = 0.05; // of the progress bar
const RENDER_STUCK_MS = 60000;

class ExportStopped extends Error {}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Waits until ready() is true, giving up if a file can't be read at all.
async function waitFor(ready, m, job) {
  const t0 = performance.now();
  while (!ready()) {
    if (job.stopped) throw new ExportStopped();
    if (performance.now() - t0 > RENDER_STUCK_MS) throw new Error(`${m.name} stopped responding`);
    await pause(1);
  }
}

// ---------- Sound ----------

// One clip's sound, read in order from timeline sample `at`.
function openClipSound(c, from) {
  const start = Math.max(from, visibleFrom(c), c.start - c.in);
  const player = makePlayer(c.m, { w: 2, h: 2 }, { video: false });
  player.start(c.in + (start - c.start));
  return { c, player, at: Math.round((start - from) * AUDIO_RATE), end: Math.round((visibleTo(c) - from) * AUDIO_RATE), left: null, state: {} };
}

// Adds the clip's sound to `mix`, which starts at timeline sample `base`.
async function addClipSound(s, mix, base, from, job) {
  const until = Math.min(s.end, base + mix.length / 2);
  while (s.at < until) {
    if (!s.left) {
      let got = null;
      await waitFor(() => { got = s.player.readAudio(AUDIO_RATE / 2); return got.length || s.player.ended(); }, s.c.m, job);
      if (!got.length) { s.at = s.end; return; } // the file's sound ends before the clip does
      s.left = got;
    }
    const frames = Math.min(s.left.length / 2, until - s.at);
    const part = s.left.subarray(0, frames * 2);
    mixClipSound(s.c, part, frames, from + s.at / AUDIO_RATE, s.state);
    const off = (s.at - base) * 2;
    for (let i = 0; i < part.length; i++) mix[off + i] += part[i];
    s.left = s.left.length > part.length ? s.left.subarray(part.length) : null;
    s.at += frames;
  }
}

async function renderSound(clips, from, samples, file, job) {
  const out = wc.createSoundFile(file);
  const open = new Map();
  try {
    for (let base = 0; base < samples; base += RENDER_SOUND_CHUNK) {
      const mix = new Float32Array(Math.min(RENDER_SOUND_CHUNK, samples - base) * 2);
      const a = from + base / AUDIO_RATE;
      const b = a + mix.length / 2 / AUDIO_RATE;
      for (const c of clips) {
        if (visibleFrom(c) >= b || visibleTo(c) <= a) continue;
        if (!open.has(c.id)) open.set(c.id, openClipSound(c, from));
        await addClipSound(open.get(c.id), mix, base, from, job);
      }
      for (const [id, s] of open) if (s.at >= s.end) { s.player.stop(); open.delete(id); }
      for (let i = 0; i < mix.length; i++) mix[i] = Math.max(-1, Math.min(1, mix[i]));
      out.write(mix);
      job.progress(base / samples, 'Mixing sound');
      if (base % (RENDER_SOUND_CHUNK * 8) === 0) await pause(0); // let the window breathe
      if (job.stopped) throw new ExportStopped();
    }
  } finally {
    for (const s of open.values()) s.player.stop();
    out.close();
  }
}

// ---------- Picture ----------

function renderCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  // Kept in ordinary memory: every pixel is read back for the file anyway.
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

// One clip's pictures at export size, starting from timeline time t.
function openClipPicture(c, t, size) {
  const v = c.m.info.video;
  const dim = v ? exportLayerSize(size, v.width, v.height, clipZoom(c)) : size;
  const player = makePlayer(c.m, dim, { audio: false, fine: true });
  if (c.m.kind !== 'image') player.start(srcTime(c, Math.max(t, visibleFrom(c))) + 1e-6);
  return { c, player, ...renderCanvas(dim.w, dim.h) };
}

// Brings a clip's canvas to the picture that belongs at time t.
async function clipPictureAt(p, t, job) {
  if (p.c.m.kind === 'image') {
    const f = !p.canvas.hasFrame && await p.player.exactFrame(0);
    if (f) {
      const px = new Uint8ClampedArray(f.data.buffer, f.data.byteOffset, f.data.byteLength);
      p.ctx.putImageData(new ImageData(px, p.canvas.width, p.canvas.height), 0, 0);
      p.canvas.hasFrame = true;
    }
  } else {
    const s = srcTime(p.c, t) + 1e-6;
    await waitFor(() => p.player.frameReady(s), p.c.m, job);
    if (p.player.drawFrameAt(s, p.canvas)) p.canvas.hasFrame = true;
  }
  if (!p.canvas.hasFrame) throw new Error(`Could not read a picture from ${p.c.m.name}`);
  return p.canvas;
}

async function renderPicture(exporter, from, frames, rate, size, job) {
  const out = renderCanvas(size.w, size.h);
  const open = new Map();
  const get = (c, t) => {
    if (!open.has(c.id)) open.set(c.id, openClipPicture(c, t, size));
    return open.get(c.id);
  };
  let writing = Promise.resolve();
  fxFailed = false;
  try {
    for (let n = 0; n < frames; n++) {
      if (job.stopped) throw new ExportStopped();
      const t = from + (n * rate.den) / rate.num;
      const layers = layersAt(t);
      for (const l of layersAt(t + PREROLL)) get(l.clip, t); // the next clips warm up
      for (const l of layers) l.canvas = await clipPictureAt(get(l.clip, t), t, job);
      composite(layers, out);
      // The preview can shrug this off; a finished video must not.
      if (fxFailed) throw new Error('Your graphics card could not draw one of the effects');
      // One frame is written while the next is drawn.
      await writing;
      writing = exporter.writeCanvas(out.canvas);
      writing.catch(() => {}); // reported by the await above, next time round
      for (const [id, p] of open) if (visibleTo(p.c) <= t) { p.player.stop(); open.delete(id); }
      job.progress((n + 1) / frames, 'Exporting', out.canvas);
    }
    await writing;
  } finally {
    await writing.catch(() => {});
    for (const p of open.values()) p.player.stop();
  }
}

// ---------- The whole export ----------

// Renders [from, to) of the timeline. `o`: { format, quality, size: { w, h }, rate,
// part, sound } with the two paths from the app. `job`: { stopped, progress(0..1, what, canvas) }.
async function renderToFile(o, from, to, job) {
  const f = EXPORT_FORMATS[o.format];
  const frames = frameCount(to - from, o.rate);
  const seconds = f.video ? (frames * o.rate.den) / o.rate.num : to - from;
  const clips = tl.clips.filter((c) => hasSound(c) && visibleFrom(c) < to && visibleTo(c) > from);
  if (!f.video && !clips.length) throw new Error('There is no sound to export here');
  const share = f.video ? RENDER_SOUND_SHARE : 0.9;
  if (clips.length) {
    await renderSound(clips, from, Math.round(seconds * AUDIO_RATE), o.sound, { get stopped() { return job.stopped; }, progress: (p, what) => job.progress(p * share, what) });
  }
  const exporter = wc.createExporter({
    output: o.part, format: o.format, quality: o.quality, width: o.size.w, height: o.size.h,
    fpsNum: o.rate.num, fpsDen: o.rate.den, audio: clips.length ? o.sound : undefined,
  });
  try {
    if (f.video) {
      await renderPicture(exporter, from, frames, o.rate, o.size, { get stopped() { return job.stopped; }, progress: (p, what, cv) => job.progress(share + p * (1 - share), what, cv) });
    }
    job.progress(1, 'Finishing the file');
    await exporter.finish();
  } catch (e) {
    await exporter.cancel();
    throw e;
  }
}
