'use strict';
// The picture a subject is picked on: one frame of the clip by itself, over the viewer,
// with what is picked in teal, what a click would add in violet and what it would take
// away dark. Or as it will look once cut out, with the settings in Adjust.

const PICK_VIEW_MOST = 1280; // pixels across: sharp enough to click on
const PICK_COLORS = { picked: [62, 230, 200, 0.5], hover: [139, 124, 255, 0.55], gone: [11, 11, 18, 0.7] };
const BEHIND_CUT = { size: 12, colors: ['#13131d', '#24243a'] }; // squares

const pickView = {
  canvas: $('su-canvas'),
  picture: document.createElement('canvas'), // the frame itself
  tint: document.createElement('canvas'), // an outline as a picture
  player: null,
  shown: 0, // how many outlines have been shown cut out

  // Gets ready for the pictures of media m.
  open(m) {
    const { width, height } = m.info.video;
    const k = Math.min(1, PICK_VIEW_MOST / Math.max(width, height));
    const size = { w: Math.max(2, Math.round(width * k)), h: Math.max(2, Math.round(height * k)) };
    this.player = makePlayer(m, size, { audio: false });
    for (const c of [this.canvas, this.picture]) Object.assign(c, { width: size.w, height: size.h });
    this.tint.width = this.tint.height = OUTLINE_SIDE;
  },

  async load(frame) {
    const f = await this.player.exactFrame(frame);
    if (!f) return false;
    const { width, height } = this.picture;
    const pixels = new Uint8ClampedArray(f.data.buffer, f.data.byteOffset, f.data.byteLength);
    this.picture.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
    return true;
  },

  // Shows a small picture instead, while following.
  loadSmall({ w, h, pixels }) {
    const small = document.createElement('canvas');
    Object.assign(small, { width: w, height: h });
    small.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
    this.picture.getContext('2d').drawImage(small, 0, 0, this.picture.width, this.picture.height);
  },

  // `hover` is { outline, away } or nothing. `cut`: the Isolate effect to show it with.
  draw(picked, hover, cut) {
    const g = this.canvas.getContext('2d');
    if (cut && picked) this.drawCut(g, picked, cut);
    else {
      g.drawImage(this.picture, 0, 0);
      if (picked) this.drawTint(g, picked, PICK_COLORS.picked);
    }
    if (hover) this.drawTint(g, hover.outline, hover.away ? PICK_COLORS.gone : PICK_COLORS.hover);
  },

  drawTint(g, outline, color) {
    this.fillTint(outline, color);
    g.drawImage(this.tint, 0, 0, this.canvas.width, this.canvas.height);
  },

  drawCut(g, picked, { effect, time }) {
    const { width, height } = this.canvas;
    const { size, colors } = BEHIND_CUT;
    for (let y = 0; y < height; y += size)
      for (let x = 0; x < width; x += size) {
        g.fillStyle = colors[(x / size + y / size) % 2];
        g.fillRect(x, y, size, size);
      }
    const step = effectStep(effect, time);
    const table = tableOf(`picked ${++this.shown}`, picked, [width, height]);
    const { w, h } = unitFrame(project);
    const px = 1 / Math.min(w / width, h / height); // as large as it is in the project
    const steps = [{ ...step, table, values: { ...step.values, ...table.values } }];
    g.drawImage(runFxSteps(this.picture, steps, px, time), 0, 0);
  },

  fillTint(outline, [r, g, b, a]) {
    const image = new ImageData(OUTLINE_SIDE, OUTLINE_SIDE);
    outline.forEach((level, i) => {
      image.data.set([r, g, b, 255 * a * Math.max(0, Math.min(1, (level - 6) / 3))], 4 * i);
    });
    this.tint.getContext('2d').putImageData(image, 0, 0);
  },

  // The mouse as a place on the picture, 0 to 1 each way, or null beside it.
  place(ev, clamp) {
    const r = this.canvas.getBoundingClientRect();
    const at = [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height];
    if (clamp) return at.map((v) => Math.max(0, Math.min(1, v)));
    return at.every((v) => v >= 0 && v <= 1) ? at : null;
  },
};
