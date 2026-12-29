'use strict';
// The export's pictures: every frame drawn at full size and handed to the engine.
function renderCanvas(w, h, deep = false) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  // Kept in ordinary memory: every pixel is read back for the file anyway.
  const ctx = context2d(canvas, deep, { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

// One clip's pictures at export size, starting from timeline time t. `deep`: the file
// has room for more than 8 bits a color, which a sequence is then drawn with too. `every`: see
// clipPlayer.
function openClipPicture(c, t, size, deep = false, every = undefined) {
  const v = c.m.info.video;
  const dim = v ? exportLayerSize(size, v.width, v.height, clipZoom(c)) : size;
  const player = clipPlayer(c, dim, { audio: false, fine: true, deep }, every);
  if (c.m.kind !== 'image') player.start(srcTime(c, Math.max(t, visibleFrom(c))) + 1e-6, c.back);
  return { c, player, ...renderCanvas(dim.w, dim.h, isDeep(c.m) || (deep && isSequence(c.m))) };
}

// Brings a clip's canvas to the picture that belongs at time t.
async function clipPictureAt(p, t, job) {
  if (p.c.m.kind === 'image') {
    const f = !p.canvas.hasFrame && (await p.player.exactFrame(0));
    if (f) {
      putPixels(p.ctx, f);
      p.canvas.hasFrame = true;
    }
  } else {
    const s = srcTime(p.c, t) + 1e-6;
    await waitFor(() => p.player.frameReady(s), p.c.m, job);
    notePictureEnd(p.c.m, p.player, s);
    if (p.player.drawFrameAt(s, p.canvas)) p.canvas.hasFrame = true;
  }
  if (!p.canvas.hasFrame) throw new Error(`Could not read a picture from ${p.c.m.name}`);
  return p.canvas;
}

async function renderPicture(exporter, from, frames, rate, size, job) {
  const out = renderCanvas(size.w, size.h, exporter.deep);
  const open = new Map();
  const every = { from, fps: rate.num / rate.den };
  const get = (c, t) => {
    if (!open.has(c.id)) open.set(c.id, openClipPicture(c, t, size, exporter.deep, every));
    return open.get(c.id);
  };
  let writing = Promise.resolve();
  fxFailed = false;
  try {
    for (let n = 0; n < frames; n++) {
      if (job.stopped) throw new ExportStopped();
      const t = from + (n * rate.den) / rate.num;
      const layers = layersAt(t);
      for (const l of fromFiles(layersAt(t + PREROLL))) get(l.clip, t); // the next clips warm up
      for (const l of fromFiles(layers)) l.canvas = await clipPictureAt(get(l.clip, t), t, job);
      composite(layers, out);
      // The preview can shrug this off; a finished video must not.
      if (fxFailed) throw new Error('Your graphics card could not draw one of the effects');
      // One frame is written while the next is drawn.
      await writing;
      writing = exporter.writeCanvas(out.canvas);
      writing.catch(() => {}); // reported by the await above, next time round
      for (const [id, p] of open)
        if (visibleTo(p.c) <= t) {
          p.player.stop();
          open.delete(id);
        }
      job.progress((n + 1) / frames, 'Exporting', out.canvas);
    }
    await writing;
  } finally {
    for (const p of open.values()) p.player.stop();
  }
}
