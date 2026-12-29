'use strict';
// Plays a sequence that is placed in another as if it were a file: the same methods
// as the engine's player (preload.js), so speed, effects, transitions, dragging the
// playhead and the export need to know nothing about it. Its picture is drawn here
// by the code that draws the edit; its sound is in sound.js.
function sequencePlayer(m, size, opts) {
  const picture = opts.video === false ? null : sequencePicture(m, size, !!opts.fine, isDeep(m) || !!opts.deep);
  const sound = opts.audio === false ? null : sequenceSound(m);
  return {
    start(t, back) {
      picture?.start(t, back);
      sound?.start(t);
    },
    stop() {
      picture?.stop();
      sound?.stop();
    },
    videoReady: () => !picture || picture.readyFirst(),
    frameReady: (t) => picture.ready(t),
    drawFrameAt: (t, canvas) => picture.drawAt(t, canvas),
    exactFrame: (index) => picture.exact(index),
    readAudio: (most) => sound.read(most),
    ended: () => !sound || sound.ended(),
  };
}

// The sequence's own frame, as large as fits in `size`.
function frameWithin(m, size) {
  const { width, height } = m.info.video;
  const k = Math.min(size.w / width, size.h / height);
  return { w: evenSize(width * k), h: evenSize(height * k) };
}

const plainCanvas = ({ w, h }, deep) => {
  const canvas = sized(w, h);
  return { canvas, ctx: context2d(canvas, deep) };
};

// `fine`: for a file, so kept in ordinary memory like the export's own canvases.
const sequenceCanvas = (size, fine, deep) => (fine ? renderCanvas(size.w, size.h, deep) : plainCanvas(size, deep));

// Draws layers of sequence m (with their pictures) onto `out`, see-through where
// there is nothing. Call it inside inSequence.
function drawSequence(layers, out, fine) {
  composite(layers, { ...out, clear: true, preview: !fine });
}

// Puts a finished picture of the sequence in the middle of `g`.
function placeSequence(g, { canvas }) {
  const { width, height } = g.canvas;
  g.clearRect(0, 0, width, height);
  g.drawImage(canvas, Math.floor((width - canvas.width) / 2), Math.floor((height - canvas.height) / 2));
}

// One picture of the sequence at its time t, not in a hurry.
async function exactSequence(m, t, size) {
  const layers = inSequence(m, () => layersAt(t));
  const pictures = await Promise.all(inSequence(m, () => layers.map((l) => exactPicture(l.clip, t, size))));
  const out = plainCanvas(size, isDeep(m));
  const canvases = pictures.map((p) => p && frameCanvas(p, size));
  inSequence(m, () =>
    drawSequence(
      layers.map((l, i) => ({ ...l, canvas: canvases[i] })),
      out,
    ),
  );
  return out;
}

function frameCanvas(frame, size) {
  const { canvas, ctx } = plainCanvas(size, isDeepFrame(frame, { width: size.w, height: size.h }));
  putPixels(ctx, frame);
  canvas.hasFrame = true;
  return canvas;
}

// The clips of sequence m being decoded.
function openParts(m, size, fine, deep) {
  const open = new Map(); // clip id -> see openPart
  let back = false; // the sequence plays backwards
  const of = (c, t) => {
    if (!open.has(c.id)) open.set(c.id, openPart(c, t, size, { fine, back, deep }));
    return open.get(c.id);
  };
  return {
    of,
    turn(way) {
      back = !!way;
    },
    stop() {
      for (const p of open.values()) p.player.stop();
      open.clear();
    },
    // Is every picture for time t decoded?
    ready(t) {
      const at = sequenceTime(m, t);
      return inSequence(m, () => {
        const parts = fromFiles(layersAt(at)).map((l) => of(l.clip, at)); // start them all, then ask
        return parts.every((p) => p.ready(at));
      });
    },
    // Starts the clips that come next, and stops those that are over.
    lookAhead(at) {
      for (const l of fromFiles(layersAt(Math.max(0, at + (back ? -1 : 1) * Math.max(PREROLL, preroll())))))
        of(l.clip, at);
      for (const [id, p] of open) {
        if (back ? visibleFrom(p.clip) <= at : visibleTo(p.clip) > at) continue;
        p.player.stop();
        open.delete(id);
      }
    },
  };
}

// `deep`: drawn with more than 8 bits a color.
function sequencePicture(m, size, fine, deep) {
  const own = frameWithin(m, size);
  const out = sequenceCanvas(own, fine, deep);
  const parts = openParts(m, own, fine, deep);
  let first = 0; // where it was started
  let shown = null; // the time of the picture on `out`

  const drawAt = (t, canvas) => {
    const at = sequenceTime(m, t);
    const isNew = inSequence(m, () => {
      const layers = layersAt(at);
      const moved = fromFiles(layers).filter((l) => parts.of(l.clip, at).draw(at));
      if (at === shown && !moved.length) return false;
      drawSequence(
        layers.map((l) => ({ ...l, canvas: isMade(l.clip) ? null : parts.of(l.clip, at).canvas })),
        out,
        fine,
      );
      parts.lookAhead(at);
      return true;
    });
    if (!isNew) return false;
    shown = at;
    placeSequence(canvas.getContext('2d'), out);
    return true;
  };
  return {
    stop: parts.stop,
    ready: parts.ready,
    drawAt,
    start(t, back) {
      parts.stop();
      parts.turn(back);
      first = t;
      shown = null;
      parts.ready(t);
    },
    readyFirst: () => parts.ready(first),
    async exact(index) {
      const { fpsNum, fpsDen } = m.info.video;
      const picture = await exactSequence(m, (index * fpsDen) / fpsNum, own);
      const whole = plainCanvas(size, deep);
      placeSequence(whole.ctx, picture);
      return { index, data: whole.ctx.getImageData(0, 0, size.w, size.h, deep ? DEEP_PIXELS : undefined).data };
    },
  };
}

// The pictures of one clip in the sequence, from time t on, or from there `back`.
function openPart(c, t, size, { fine, back, deep }) {
  const v = c.m.info.video;
  const dim = fine && v ? exportLayerSize(size, v.width, v.height, clipZoom(c)) : size;
  const player = clipPlayer(c, dim, { audio: false, fine, deep });
  const { canvas } = sequenceCanvas(dim, fine, isDeep(c.m) || (deep && isSequence(c.m)));
  const fail = () => {
    // The preview does without; a finished video must not.
    if (fine) throw new Error(`Could not read a picture from ${c.m.name}`);
    return true;
  };
  if (c.m.kind === 'image') return { clip: c, player, canvas, ...stillPart(player, canvas, dim, fail) };
  const when = (at) => srcTime(c, at) + 1e-6;
  const first = back ? Math.min(t, visibleTo(c) - frameDur()) : Math.max(t, visibleFrom(c));
  player.start(when(first), !c.back !== !back);
  return {
    ...{ clip: c, player, canvas },
    ready: (at) => player.frameReady(when(at)),
    draw(at) {
      const isNew = player.drawFrameAt(when(at), canvas);
      if (fine) notePictureEnd(c.m, player, when(at));
      if (isNew) canvas.hasFrame = true;
      else if (!canvas.hasFrame) fail();
      return isNew;
    },
  };
}

// A photo is read once.
function stillPart(player, canvas, dim, fail) {
  let state = 'reading';
  player.exactFrame(0).then(
    (f) => {
      if (f) canvas.getContext('2d').drawImage(frameCanvas(f, dim), 0, 0);
      canvas.hasFrame = !!f;
      state = f ? 'new' : 'failed';
    },
    () => {
      state = 'failed';
    },
  );
  return {
    ready: () => state !== 'reading',
    draw() {
      if (state === 'failed') fail();
      if (state !== 'new') return false;
      state = 'drawn';
      return true;
    },
  };
}
