'use strict';
// Following a dragged playhead through sequences placed in the edit: the small
// pictures (playback/strips.js) are made of the files inside, and put together here.

// The stretches of video files the edit on stage shows from `from` to `to`, also
// inside sequences (see wantedParts in playback/strip-plan.js). `at`: the playhead.
function videosWanted(from, to, at) {
  const shows = (c) => trackKind(c.track) === 'video' && !c.disabled && visibleFrom(c) < to && visibleTo(c) > from;
  return clipsNear(from, to)
    .filter((c) => shows(c) && (isSequence(c.m) || canStrip(c.m)))
    .flatMap((c) => {
      const [first, last] = mediaSpan(c, Math.max(from, visibleFrom(c)), Math.min(to, visibleTo(c)));
      const [a, b] = [Math.max(0, first), Math.min(mediaLength(c.m), last)];
      const here = mediaTime(c, at);
      return isSequence(c.m) ? inSequence(c.m, () => videosWanted(a, b, here)) : [{ m: c.m, from: a, to: b, at: here }];
    });
}

// Is there a small picture of every clip that sequence m shows at its time t?
function sequenceCovered(m, t, test) {
  const at = sequenceTime(m, t);
  return inSequence(m, () => stripsCover(layersAt(at), at, test));
}

async function sequenceStrip(m, t) {
  const at = sequenceTime(m, t);
  const size = frameWithin(m, prog.size);
  const layers = inSequence(m, () => layersAt(at));
  const pictures = await Promise.all(inSequence(m, () => layers.map((l) => quickPicture(l.clip, at, size))));
  const out = plainCanvas(size);
  const canvases = pictures.map((p) => p && (p.data ? frameCanvas(p, size) : fittedCanvas(p, size)));
  inSequence(m, () =>
    drawSequence(
      layers.map((l, i) => ({ ...l, canvas: canvases[i] })),
      out,
    ),
  );
  return out.canvas;
}

function fittedCanvas(picture, size) {
  const { canvas, ctx } = plainCanvas(size);
  drawFitted(ctx, picture);
  canvas.hasFrame = true;
  return canvas;
}
