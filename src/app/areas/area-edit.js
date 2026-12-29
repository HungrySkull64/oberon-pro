'use strict';
// Changing a drawn area on the picture, for the effect last touched in Adjust: drag its
// points, click its line for another one, double-click a point to make it round or sharp,
// and right-click for the rest. The handle in its middle, which moves all of it, is
// fx/spots.js. The sums are in loops.js; draw.js draws new ones on the same layer.

const svgPart = (tag, cls, attributes = {}) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  el.setAttribute('class', cls);
  for (const [name, v] of Object.entries(attributes)) el.setAttribute(name, v);
  return el;
};

// How places on clip c's picture, in percent, lie on screen: `to` gives pixels from the
// layer's corner, and `from` a place from the mouse.
function areaPlaces(c) {
  const at = clipPlacement(c, tl.playhead);
  const { w, h } = unitFrame(project);
  const box = $('screen').getBoundingClientRect();
  const r = canvas.getBoundingClientRect();
  return {
    shape: w / h,
    to: ([x, y]) => {
      const [u, v] = pictureToFrame(at, [x / 100, y / 100], w, h);
      return [r.left - box.left + u * r.width, r.top - box.top + v * r.height];
    },
    from: (ev) => {
      const frame = [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height];
      return frameToPicture(at, frame, w, h).map((v) => withinReach(v * 100));
    },
  };
}

const linePath = (curves, to) =>
  curves
    .map(([from, a, b, end], i) => {
      const say = (p) =>
        to(p)
          .map((v) => v.toFixed(1))
          .join(' ');
      return `${i ? '' : `M${say(from)}`}C${say(a)} ${say(b)} ${say(end)}`;
    })
    .join('');

// Changes the area of effect `id` everywhere: at rest and in all its keyframes, so that
// they keep the same points and can move from one to another. False, with nothing changed, if
// it would become too much to keep.
function reshapeArea(c, id, change) {
  const e = effectOf(c, id);
  const changed = (text) => change(readLoops(text));
  const atRest = changed(e.params.areaPath);
  const keys = isKeyed(e, 'areaPath') ? keysOf(e, 'areaPath').map((k) => ({ ...k, v: changed(k.v) })) : [];
  if ([atRest, ...keys.map((k) => k.v)].some(isTooDetailed)) {
    setStatusHint('This effect has as many shapes and points as it can hold. Add the effect again for more');
    return false;
  }
  commit();
  if (keys.length) {
    const written = keys.map((k) => ({ ...k, v: writeLoops(k.v) }));
    c.effects = withKeys(c.effects, id, 'areaPath', written);
  }
  c.effects = withParam(c.effects, id, 'areaPath', writeLoops(atRest));
  return true;
}

const TWICE = 450; // ms between the presses of a double click

const areaEdit = {
  el: svgPart('svg', 'area-lines'),
  picked: null, // the point last touched: { loop, point }
  drag: null, // { c, id, at, from, moved, twice }
  last: { point: '', at: 0 }, // the point pressed last and when: pressed twice, it turns round

  now() {
    const now = areaDraw.now || picking.on ? null : spots.now();
    return now?.spot.loops ? now : null;
  },
  area({ c, e }) {
    return readLoops(paramsAt(e, adjustTime(c)).areaPath);
  },

  show() {
    if (areaDraw.now) return; // the layer is in use
    const now = this.now();
    this.el.toggleAttribute('hidden', !now);
    this.el.replaceChildren();
    if (!now) {
      this.picked = null;
      return;
    }
    const { to, shape } = areaPlaces(now.c);
    this.area(now).forEach((points, loop) => {
      const d = `${linePath(loopCurves(points, shape), to)}Z`;
      this.el.append(svgPart('path', 'area-line under', { d }), svgPart('path', 'area-line', { d }));
      const grip = svgPart('path', 'area-grip', { d });
      grip.dataset.loop = loop;
      this.el.append(grip, ...points.map((p, point) => this.handle(p, { loop, point }, to)));
    });
  },

  handle(p, at, to) {
    const [x, y] = to([p.x, p.y]);
    const picked = this.picked?.loop === at.loop && this.picked.point === at.point;
    const size = 9;
    const el = svgPart('rect', `area-point${picked ? ' picked' : ''}`, {
      ...{ x: x - size / 2, y: y - size / 2, width: size, height: size, rx: p.round ? size / 2 : 1 },
    });
    Object.assign(el.dataset, at);
    return el;
  },

  press(ev) {
    const now = this.now();
    if (!now) return;
    const { c, e } = now;
    const { loop, point } = ev.target.dataset;
    let at = { loop: +loop, point: +point };
    const onLine = point === undefined;
    const pressed = onLine ? '' : `${loop} ${point}`;
    const twice = !onLine && this.last.point === pressed && ev.timeStamp - this.last.at < TWICE;
    this.last = { point: twice ? '' : pressed, at: ev.timeStamp };
    this.drag = { c, id: e.id, at, from: ev, moved: false, twice };
    if (onLine) {
      const { from, shape } = areaPlaces(c);
      const place = nearestOnLoops(this.area(now), from(ev), shape);
      comeToClip(c);
      if (!reshapeArea(c, e.id, (loops) => withPointOnLine(loops, place, shape))) {
        this.drag = null;
        return;
      }
      at = { loop: place.loop, point: place.after + 1 };
      Object.assign(this.drag, { at, moved: true });
      redrawProgram();
    }
    this.picked = at;
    this.el.setPointerCapture(ev.pointerId);
    this.show();
  },

  move(ev) {
    const { drag } = this;
    const now = this.now();
    if (!drag || !now) return;
    if (!drag.moved && Math.hypot(ev.clientX - drag.from.clientX, ev.clientY - drag.from.clientY) < 2) return;
    if (!drag.moved) commit();
    drag.moved = true;
    const [x, y] = areaPlaces(drag.c).from(ev);
    changeLive(drag.c, drag.id, { areaPath: writeLoops(withPoint(this.area(now), drag.at, { x, y })) });
  },

  drop() {
    const { drag } = this;
    this.drag = null;
    if (drag?.moved) lookChanged();
    else if (drag?.twice && this.now()) {
      const { loop, point } = drag.at;
      this.turnRound(drag.at, !this.area(this.now())[loop][point].round);
    }
  },

  // Changes the area for good, through all its keyframes.
  change(how) {
    const now = this.now();
    if (!now) return;
    this.picked = null;
    if (reshapeArea(now.c, now.e.id, how)) lookChanged();
  },
  removePoint(at) {
    this.change((loops) => withoutPoint(loops, at));
  },
  turnRound(at, round) {
    this.change((loops) => withPoint(loops, at, { round }));
  },
};

function areaMenu(ev) {
  ev.preventDefault();
  ev.stopPropagation();
  const now = areaEdit.now();
  const { loop, point } = ev.target.dataset;
  if (!now || loop === undefined) return;
  const at = { loop: +loop, point: +point };
  const p = areaEdit.area(now)[at.loop]?.[at.point];
  const ofPoint = p && [
    { label: p.round ? 'Make it a sharp corner' : 'Make it round', action: () => areaEdit.turnRound(at, !p.round) },
    { label: 'Remove this point', keys: 'Delete', action: () => areaEdit.removePoint(at) },
    { line: true },
  ];
  const removeLoop = () => areaEdit.change((loops) => withLoop(loops, at.loop, () => []));
  openMenu(ev.clientX, ev.clientY, [...(ofPoint || []), { label: 'Remove this shape', action: removeLoop }]);
}

areaEdit.el.setAttribute('hidden', '');
$('screen').append(areaEdit.el);
areaEdit.el.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0 || areaDraw.now) return;
  ev.stopPropagation(); // not looking around the picture
  areaEdit.press(ev);
});
areaEdit.el.addEventListener('pointermove', (ev) => areaEdit.move(ev));
for (const end of ['pointerup', 'pointercancel']) areaEdit.el.addEventListener(end, () => areaEdit.drop());
areaEdit.el.addEventListener('dblclick', (ev) => ev.stopPropagation());
areaEdit.el.addEventListener('contextmenu', areaMenu);
areaEdit.el.addEventListener(
  'wheel',
  (ev) => {
    ev.preventDefault();
    viewZoom.by(ev.deltaY < 0 ? 1.2 : 1 / 1.2, ev.clientX, ev.clientY);
  },
  { passive: false },
);

// Delete takes away the point last touched, until something else is.
window.addEventListener(
  'pointerdown',
  (ev) => {
    if (!areaEdit.picked || areaEdit.el.contains(ev.target) || ev.target.closest('.menu')) return;
    areaEdit.picked = null;
    areaEdit.show();
  },
  true,
);
window.addEventListener(
  'keydown',
  (ev) => {
    if (!areaEdit.picked || !['Delete', 'Backspace'].includes(ev.key) || ev.target.closest('input, textarea')) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    if (!areaEdit.drag && areaEdit.now()) areaEdit.removePoint(areaEdit.picked);
  },
  true,
);
