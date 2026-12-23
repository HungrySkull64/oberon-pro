'use strict';
// Putting pictures on canvases: each decoded frame goes on a small canvas of its
// own, and those are layered onto the viewer or the export's canvas.
const canvas = $('canvas');
const ctx2d = canvas.getContext('2d', { alpha: false, desynchronized: true });

function sizeCanvas(w, h) {
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

// Each picture is first put on its own small canvas, then layered onto the
// viewer with its opacity and motion (position, scale, rotation).
const layerCanvases = new Map();

// `deep` may be left out for one that is there already. `size`: { w, h }, if it isn't the viewer's.
function layerCanvas(key, deep, { w, h } = { w: canvas.width, h: canvas.height }) {
  let c = layerCanvases.get(key);
  if (!c || (deep !== undefined && c.deep !== deep)) {
    c = document.createElement('canvas');
    context2d(c, deep);
    layerCanvases.set(key, c);
  }
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
    c.hasFrame = false;
  }
  return c;
}

// `size`: the frame's, if it isn't the viewer's.
function putFrame(key, frame, size = { w: canvas.width, h: canvas.height }) {
  const deep = isDeepFrame(frame, { width: size.w, height: size.h });
  const c = layerCanvas(key, deep, size);
  if (!deep && frame.data.byteLength !== c.width * c.height * 4) return c; // from before a size change
  putPixels(c.getContext('2d'), frame);
  c.hasFrame = true;
  return c;
}

// Like putFrame, for a picture of any size: fitted and centered, as the engine does.
function putPicture(key, picture, size) {
  const c = layerCanvas(key, undefined, size);
  drawFitted(c.getContext('2d'), picture);
  c.hasFrame = true;
  return c;
}

function drawFitted(g, picture) {
  const { width, height } = g.canvas;
  const scale = Math.min(width / picture.width, height / picture.height);
  const [w, h] = [picture.width, picture.height].map((side) => Math.round(side * scale));
  g.clearRect(0, 0, width, height);
  g.drawImage(picture, Math.floor((width - w) / 2), Math.floor((height - h) / 2), w, h);
}

function forgetLayer(key) {
  layerCanvases.delete(key);
}
let pictureCount = 0; // goes up whenever the viewer's picture is drawn again
const VIEWER_OUT = { canvas, ctx: ctx2d, preview: true };

// Layers pictures onto `out`: { canvas, ctx } of the viewer or the export, or of a
// sequence placed in another (`clear`: see-through where nothing is; `preview`), so
// what you see is what you export. Everything here works in `out`, never in the
// viewer directly.
// layers: [{ canvas, alpha (0..1), clip, t (timeline time), transitions }], bottom first, as
// layersAt gives them plus the picture. No clip means drawn as it is. Text and
// shapes need no canvas: they are drawn here.
function composite(layers, out = VIEWER_OUT) {
  const g = out.ctx;
  const { width, height } = out.canvas;
  g.globalAlpha = 1;
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (out.clear) g.clearRect(0, 0, width, height);
  else {
    g.fillStyle = '#000';
    g.fillRect(0, 0, width, height);
  }
  const inViewer = out === VIEWER_OUT;
  if (inViewer) pictureCount++;
  const view = { plain: !!out.preview && !quality.effects, showPicked: inViewer ? pickedShown() : null };
  const ready = layers.filter((l) => isMade(l.clip) || (l.canvas && l.canvas.hasFrame));
  stackLayers(
    ready.map((l) => ({ ...l, ...view, clip: inViewer ? tryOn.on(l.clip) : l.clip })),
    g,
    width,
    height,
  );
  if (inViewer) compare.draw(ready);
}

// The Source viewer's single picture.
function draw(frame) {
  composite([{ canvas: putFrame('source', frame), alpha: 1 }]);
}
