'use strict';
// Is a part of the edit too much for this computer to draw while it plays? That is
// measured, with empty pictures: how long a frame takes hardly depends on what is in it.
const HEAVY_SHARE = 0.4; // of a frame's time; decoding, sound and the rest need theirs

// Can the layers of one moment be heavy at all? Most edits are plain cuts, which needn't be measured.
function mayBeHeavy(layers) {
  const drawn = (l) =>
    isSequence(l.clip.m) ||
    (l.transitions || []).some(hasShader) ||
    clipEffects(l.clip, 'video').some((e) => EFFECT_BY_TYPE.get(e.type).passes);
  return layers.length > 3 || layers.some(drawn);
}

function emptyPicture(c, size) {
  const picture = sized(size.w, size.h);
  const deep = isDeep(c.m);
  const data = deep ? new Float16Array(size.w * size.h * 4) : new Uint8ClampedArray(size.w * size.h * 4);
  putPixels(context2d(picture, deep), { data });
  picture.hasFrame = true;
  return picture;
}

// Draws what shows at time t of the edit on stage, or of a sequence in it.
function drawEmpty(t, out, more) {
  const size = { w: out.canvas.width, h: out.canvas.height };
  const picture = ({ clip }) => {
    if (isMade(clip)) return null;
    if (!isSequence(clip.m)) return emptyPicture(clip, out.sizeOf(clip));
    const inner = plainCanvas(size, isDeep(clip.m));
    const at = sequenceTime(clip.m, srcTime(clip, t));
    inSequence(clip.m, () => drawEmpty(at, { ...inner, sizeOf: () => size }, { clear: true }));
    return Object.assign(inner.canvas, { hasFrame: true });
  };
  composite(
    layersAt(t).map((l) => ({ ...l, canvas: picture(l) })),
    { ...out, preview: true, ...more },
  );
}

// Seconds it takes to draw the playing preview's picture for time t.
function drawSeconds(t) {
  const draw = () => {
    // A new one each time: a canvas that is read from more often moves to slower memory.
    const canvas = sized(prog.playSize.w, prog.playSize.h);
    const ctx = canvas.getContext('2d');
    const began = performance.now();
    drawEmpty(t, { canvas, ctx, sizeOf: (c) => clipSize(c, true) });
    ctx.getImageData(0, 0, 1, 1); // waits for the graphics card
    return (performance.now() - began) / 1000;
  };
  draw(); // the first time, shaders are still being made
  return draw();
}

// The moments of a part to measure: near its ends, where transitions are, and in the middle.
const momentsOf = ({ from, frames }) => [0.5, 0.1, 0.9].map((k) => from + Math.floor(frames * k) / project.fps);
// Pictures in between are drawn by the engine, which is always much work.
const hasInBetween = (t) => layersAt(t).some((l) => isSmooth(l.clip));
const tooSlow = (t) => hasInBetween(t) || (mayBeHeavy(layersAt(t)) && drawSeconds(t) > HEAVY_SHARE * frameDur());
