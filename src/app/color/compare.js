'use strict';
// Seeing what a grade does. Compare lays the picture without its grade, or one held from
// another shot, over part of the preview, with a line to drag. Trying a look on shows it
// on a clip while the mouse rests on it. Both are only for looking: the edit, its exports
// and the scopes never have them.

// A clip shown with other effects than it has, for a moment.
const tryOn = {
  id: null,
  effects: null,
  on(c) {
    return c && c.id === this.id ? { ...c, effects: this.effects } : c;
  },
  start(c, effects) {
    Object.assign(this, { id: c.id, effects });
    redrawProgram();
  },
  stop() {
    if (this.id === null) return;
    Object.assign(this, { id: null, effects: null });
    redrawProgram();
  },
};

const compare = {
  on: false,
  at: 0.5, // where the line is, 0..1 across
  held: null, // a picture kept to compare with, or null for the one before grading
  box: make('div', 'compare'),
  line: make('div', 'compare-line'),
  out: null,

  // Draws the other picture, for the same layers as the viewer's.
  draw(layers) {
    const shows = this.on && layers.some((l) => l.clip);
    this.box.hidden = this.line.hidden = !shows;
    if (!shows) return;
    const { canvas: cv, ctx } = this.out;
    if (cv.width !== canvas.width || cv.height !== canvas.height)
      Object.assign(cv, { width: canvas.width, height: canvas.height });
    if (this.held) drawFitted(ctx, this.held);
    else
      composite(
        layers.map((l) => ({ ...l, ungraded: true })),
        this.out,
      );
    this.place();
  },

  // Keeps it on the picture, wherever zooming has taken that.
  place() {
    if (this.box.hidden) return;
    const r = canvas.getBoundingClientRect();
    spots.put(this.box, [0, 0]);
    Object.assign(this.box.style, { width: `${r.width}px`, height: `${r.height}px` });
    this.box.style.clipPath = `inset(0 ${100 - this.at * 100}% 0 0)`;
    spots.put(this.line, [this.at, 0]);
    this.line.style.height = `${r.height}px`;
    this.line.dataset.left = this.held ? 'Held' : 'Before';
    this.line.dataset.right = this.held ? 'Now' : 'After';
    this.line.setAttribute('aria-valuenow', Math.round(this.at * 100));
  },

  move(at) {
    this.at = Math.max(0, Math.min(1, at));
    this.place();
  },

  toggle(on = !this.on) {
    if (view.mode !== 'timeline') return;
    this.on = on;
    if (!on) this.box.hidden = this.line.hidden = true;
    redrawProgram();
    renderEffects();
  },

  // Keeps the picture on screen, to compare other shots with, or lets it go.
  hold() {
    if (this.held) this.held = null;
    else {
      this.held = sized(canvas.width, canvas.height);
      this.held.getContext('2d').drawImage(canvas, 0, 0);
      setStatusHint('Picture held. Go to another shot to see the two side by side');
    }
    this.toggle(!!this.held);
  },
};

function buildCompare() {
  const cv = document.createElement('canvas');
  compare.out = { canvas: cv, ctx: cv.getContext('2d'), preview: true };
  compare.box.append(cv);
  compare.box.hidden = compare.line.hidden = true;
  const { line } = compare;
  line.tabIndex = 0;
  line.title = 'Drag to see more of one or the other';
  for (const [name, value] of Object.entries({
    role: 'slider',
    'aria-label': 'Where the two pictures meet',
    'aria-valuemin': 0,
    'aria-valuemax': 100,
  }))
    line.setAttribute(name, value);
  $('frame').append(compare.box, line);
  let held = false;
  line.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.stopPropagation(); // not looking around the picture
    line.setPointerCapture(ev.pointerId);
    held = true;
  });
  line.addEventListener('pointermove', (ev) => {
    if (!held) return;
    const r = canvas.getBoundingClientRect();
    compare.move((ev.clientX - r.left) / r.width);
  });
  const drop = () => {
    if (held) line.blur(); // the keys are for the edit again
    held = false;
  };
  line.addEventListener('pointerup', drop);
  line.addEventListener('pointercancel', drop);
  line.addEventListener('dblclick', (ev) => {
    ev.stopPropagation();
    compare.move(0.5);
  });
  line.addEventListener('keydown', (ev) => {
    const by = { ArrowLeft: -0.02, ArrowRight: 0.02 }[ev.key];
    if (!by) return;
    ev.preventDefault();
    ev.stopPropagation();
    compare.move(compare.at + by);
  });
}
buildCompare();
