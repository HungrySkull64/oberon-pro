'use strict';
// Pointing at a color in the picture, for Picked Color: click it, or drag a box over all
// of it. With Shift, what is pointed at is added to what was before.

const SAMPLE_WIDE = 480; // pixels across of the copy that is read
const SAMPLE_CLICK = 2; // how many of those around a click count too

const sampler = {
  now: null, // { c: clip id, id: effect id }
  pixels: [], // everything pointed at since it opened
  el: make('div', 'sampler'),
  box: make('i'),

  open(c, id) {
    if (activeMode().playing()) activeMode().pause();
    this.now = { c: c.id, id };
    this.pixels = [];
    this.box.hidden = true;
    renderEffects();
    setStatusHint('Click a color in the picture, or drag a box over all of it. Shift adds more. Esc when done');
  },
  close() {
    if (!this.now) return;
    this.now = null;
    renderEffects();
  },
  // The clip and effect it is for, while both are there and on screen.
  target() {
    const c = this.now && tl.clips.find((x) => x.id === this.now.c);
    const e = c && effectOf(c, this.now.id);
    return e && view.mode === 'timeline' && isAt(c, tl.playhead) ? { c, e } : null;
  },
  show() {
    if (this.now && !this.target()) this.now = null;
    this.el.hidden = !this.now;
    if (this.el.hidden) return;
    const r = canvas.getBoundingClientRect();
    spots.put(this.el, [0, 0]);
    Object.assign(this.el.style, { width: `${r.width}px`, height: `${r.height}px` });
  },
};

// Clip c's picture as effect `id` gets it, small, or null if it isn't on screen yet.
function pictureBefore(c, id) {
  const shown = exactProg.shown?.t === tl.playhead && exactProg.shown.canvases.get(c.id);
  if (!shown) return null;
  const effects = c.effects.slice(
    0,
    c.effects.findIndex((e) => e.id === id),
  );
  const out = renderCanvas(SAMPLE_WIDE, Math.round((SAMPLE_WIDE * shown.height) / shown.width));
  out.ctx.drawImage(withEffects({ ...c, effects }, tl.playhead, shown), 0, 0, out.canvas.width, out.canvas.height);
  return out;
}

// The pixels between two places in the frame, each [across, down] from 0 to 1.
function pixelsBetween({ canvas: cv, ctx }, c, from, to) {
  const at = clipPlacement(c, tl.playhead);
  const { w, h } = unitFrame(project);
  const [a, b] = [from, to].map((place) => {
    const [u, v] = frameToPicture(at, place, w, h);
    return [u * cv.width, v * cv.height];
  });
  const [x0, x1] = [Math.min(a[0], b[0]) - SAMPLE_CLICK, Math.max(a[0], b[0]) + SAMPLE_CLICK].map(Math.round);
  const [y0, y1] = [Math.min(a[1], b[1]) - SAMPLE_CLICK, Math.max(a[1], b[1]) + SAMPLE_CLICK].map(Math.round);
  const { data } = ctx.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  const out = [];
  // Every pixel of a small box, some of a large one. See-through ones have no color.
  const step = Math.max(1, Math.floor(data.length / 4 / 4000));
  for (let i = 0; i < data.length; i += 4 * step) if (data[i + 3] > 200) out.push([...data.subarray(i, i + 3)]);
  return out;
}

function sampleColors(from, to, add) {
  const { c, e } = sampler.target();
  const picture = pictureBefore(c, e.id);
  if (!picture) {
    setStatusHint('The picture is still loading. Try again in a moment');
    return;
  }
  const found = pixelsBetween(picture, c, from, to);
  if (!found.length) return;
  sampler.pixels = add ? [...sampler.pixels, ...found] : found;
  commit();
  const values = Object.entries(pickedRange(sampler.pixels));
  c.effects = values.reduce((list, [key, v]) => withValue(list, e.id, key, v, adjustTime(c)), c.effects);
  lookChanged();
}

function buildSampler() {
  const { el, box } = sampler;
  el.hidden = true;
  el.append(box);
  $('frame').append(el);
  let from = null;
  const place = (ev) => {
    const r = el.getBoundingClientRect();
    return [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height].map((v) => Math.max(0, Math.min(1, v)));
  };
  el.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.stopPropagation(); // not looking around the picture
    el.setPointerCapture(ev.pointerId);
    from = place(ev);
  });
  el.addEventListener('pointermove', (ev) => {
    if (!from) return;
    const to = place(ev);
    const [x, y] = [0, 1].map((i) => Math.min(from[i], to[i]) * 100);
    const [w, h] = [0, 1].map((i) => Math.abs(from[i] - to[i]) * 100);
    box.hidden = false;
    Object.assign(box.style, { left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` });
  });
  el.addEventListener('pointerup', (ev) => {
    if (!from) return;
    const start = from;
    from = null;
    box.hidden = true;
    if (sampler.target()) sampleColors(start, place(ev), ev.shiftKey);
  });
  el.addEventListener('pointercancel', () => {
    from = null;
    box.hidden = true;
  });
}
buildSampler();
