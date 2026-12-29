'use strict';
// Drawing a new area on the picture: click point after point, or hold the button and draw
// freely, or both by turns. Coming back to the first point closes it. It uses the layer
// of area-edit.js.

const CLOSE_BY = 10; // pixels from the first point
const DRAG_FREELY = 5; // pixels before holding the button draws a line

const areaDraw = {
  now: null, // { c: clip id, id: effect id }
  points: [],
  stroke: null, // places of the line being drawn freely
  from: null, // the event that pressed the button
  mouse: null, // the last event over the picture
  says: make('div', 'area-says'),

  open(c, id) {
    if (activeMode().playing()) activeMode().pause();
    setMode('timeline');
    showPanel('viewer');
    comeToClip(c);
    adjust.focus = id;
    this.now = { c: c.id, id };
    Object.assign(this, { points: [], stroke: null, from: null, mouse: null });
    showOnPicture();
  },
  close() {
    if (!this.now) return;
    this.now = null;
    this.says.hidden = true;
    areaEdit.el.classList.remove('drawing');
    showOnPicture();
  },

  // The clip and effect it is for, while both are there and on screen.
  target() {
    const c = this.now && tl.clips.find((x) => x.id === this.now.c);
    const e = c && effectOf(c, this.now.id);
    const there = e && e.on && view.mode === 'timeline' && !prog.playing && isAt(c, tl.playhead);
    return there && adjust.clips.includes(c) ? { c, e } : null;
  },

  show() {
    if (!this.now) return;
    const target = this.target();
    if (!target) {
      this.close();
      return;
    }
    const { el } = areaEdit;
    el.removeAttribute('hidden');
    el.classList.add('drawing');
    this.says.hidden = false;
    this.says.textContent = this.points.length
      ? 'Click the first point to finish, or press Enter · Backspace takes back a point · Esc cancels'
      : 'Click around the area, or hold the button and draw it freely · Esc cancels';
    const places = areaPlaces(target.c);
    el.replaceChildren(...this.line(places), ...this.points.map((p, i) => this.dot(p, i, places)));
  },

  // What is drawn so far, on to the mouse.
  line({ to, from, shape }) {
    const mouse = this.mouse && !this.stroke ? [from(this.mouse)] : [];
    const ahead = [...(this.stroke || mouse)].map(([x, y]) => ({ x, y, round: false }));
    const all = [...this.points, ...ahead];
    if (all.length < 2) return [];
    const d = linePath(loopCurves(all, shape).slice(0, -1), to);
    return [svgPart('path', 'area-line under', { d }), svgPart('path', 'area-line', { d })];
  },
  dot(p, i, { to }) {
    const [cx, cy] = to([p.x, p.y]);
    const first = i === 0 && this.points.length > 2;
    const closes = first && this.mouse && this.isBack(this.mouse);
    return svgPart('circle', `area-dot${first ? ' first' : ''}${closes ? ' closes' : ''}`, {
      cx,
      cy,
      r: first ? 6 : 3.5,
    });
  },

  // Is the mouse on the first point again, with enough of an area to close?
  isBack(ev) {
    const target = this.target();
    if (!target || this.points.length < 3) return false;
    const [x, y] = areaPlaces(target.c).to([this.points[0].x, this.points[0].y]);
    const box = $('screen').getBoundingClientRect();
    return Math.hypot(ev.clientX - box.left - x, ev.clientY - box.top - y) <= CLOSE_BY;
  },

  press(ev) {
    const target = this.target();
    if (!target) return;
    if (this.isBack(ev)) {
      this.finish();
      return;
    }
    const [x, y] = areaPlaces(target.c).from(ev);
    this.points = [...this.points, { x, y, round: false }];
    Object.assign(this, { from: ev, mouse: ev });
    areaEdit.el.setPointerCapture(ev.pointerId);
    this.show();
  },
  move(ev) {
    const target = this.target();
    if (!target) return;
    this.mouse = ev;
    const { from } = this;
    if (from && !this.stroke && Math.hypot(ev.clientX - from.clientX, ev.clientY - from.clientY) >= DRAG_FREELY)
      this.stroke = [];
    if (this.stroke) this.stroke.push(areaPlaces(target.c).from(ev));
    this.show();
  },
  release(ev) {
    const { stroke, points } = this;
    Object.assign(this, { from: null, stroke: null });
    const target = this.target();
    if (!target || !stroke) return;
    const { shape } = areaPlaces(target.c);
    const start = points.at(-1);
    const line = [[start.x, start.y], ...stroke];
    // Drawn in one go, it closes where the button was let go of.
    if (points.length === 1) {
      this.points = pointsAlong(line, shape, true);
      this.finish();
      return;
    }
    this.points = [...points.slice(0, -1), ...pointsAlong(line, shape, false)];
    if (this.isBack(ev)) {
      this.points = this.points.slice(0, -1);
      this.finish();
    } else this.show();
  },

  takeBack() {
    this.points = this.points.slice(0, -1);
    this.show();
  },
  finish() {
    const target = this.target();
    const loop = this.points;
    if (!target || loop.length < 3) return;
    this.close();
    if (!reshapeArea(target.c, target.e.id, (loops) => withDrawn(loops, loop))) return;
    lookChanged();
    setStatusHint('Drag the points to change it · Click the line for another · Double-click one to make it round');
  },
};

areaDraw.says.hidden = true;
areaDraw.says.setAttribute('role', 'status');
$('screen').append(areaDraw.says);
areaEdit.el.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0 || !areaDraw.now) return;
  ev.stopPropagation();
  areaDraw.press(ev);
});
areaEdit.el.addEventListener('pointermove', (ev) => areaDraw.now && areaDraw.move(ev));
areaEdit.el.addEventListener('pointerup', (ev) => areaDraw.now && areaDraw.release(ev));
areaEdit.el.addEventListener('pointercancel', () => Object.assign(areaDraw, { from: null, stroke: null }));

const DRAW_KEYS = {
  Escape: () => areaDraw.close(),
  Enter: () => areaDraw.finish(),
  Backspace: () => areaDraw.takeBack(),
  Delete: () => areaDraw.takeBack(),
};
window.addEventListener(
  'keydown',
  (ev) => {
    if (!areaDraw.now || ev.target.closest('input:not([type=range]), textarea, select')) return;
    const undo = ev.key.toLowerCase() === 'z' && (ev.ctrlKey || ev.metaKey);
    const act = undo ? DRAW_KEYS.Backspace : DRAW_KEYS[ev.key];
    if (!act) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    act();
  },
  true,
);
