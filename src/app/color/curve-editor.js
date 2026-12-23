'use strict';
// The curves drawn by hand in the Adjust panel. Click the line to add a point, drag
// it, and double-click it to take it away. The curves themselves: curve.js.

const CURVE_VIEW = { w: 440, tone: 320, ring: 220 };
const curveTabs = new Map(); // effect id -> the curve being shown

function curveFace(c, e, def) {
  const all = def.params.filter((p) => p.type === 'curve');
  const p = all.find((x) => x.key === curveTabs.get(e.id)) || all[0];
  const face = make('div', 'cv-face');
  face.append(curveHead(c, e, p, all), curveBox(c, e.id, p));
  if (p.about) face.append(make('div', 'cv-about', p.about));
  if (isKeyed(e, p.key)) {
    const lane = keyLane(c, e.id, p, () => changeLive(c, e.id, {}));
    adjust.live.push(lane);
    face.append(lane);
  }
  return [face];
}

// The curves to choose from, with a dot on those that do something.
function curveHead(c, e, p, all) {
  const head = make('div', 'cv-head');
  const key = keyButton(c, e.id, p);
  adjust.all.push(key);
  adjust.live.push(key);
  const tabs = all.map((x) => {
    const b = showPressed(make('button', 'tool', x.label), x === p);
    b.show = () => b.classList.toggle('used', isKeyed(effectOf(c, e.id), x.key) || curveNow(c, e.id, x) !== x.v);
    b.show();
    adjust.all.push(b);
    b.addEventListener('click', () => {
      curveTabs.set(e.id, x.key);
      renderEffects();
    });
    return b;
  });
  const reset = iconButton('↺', 'Straighten this curve', () => {
    commit();
    changeLive(c, e.id, { [p.key]: p.v });
    lookChanged();
  });
  sayAs(reset, `Reset ${p.label}`);
  head.append(key, ...tabs, reset);
  head.addEventListener('contextmenu', (ev) => keyMenu(ev, c, e.id, p));
  return head;
}

const curveNow = (c, id, p) => valueAt(effectOf(c, id), p, adjustTime(c));

function curveBox(c, id, p) {
  const box = make('div', `cv-box${p.ring ? ' ring' : ''}`);
  const cv = sized(CURVE_VIEW.w, p.ring ? CURVE_VIEW.ring : CURVE_VIEW.tone);
  const dots = make('div');
  box.append(cv, dots);
  box.title = 'Click to add a point, drag to bend, double-click a point to take it away';
  let shown = null;
  box.show = () => {
    const text = curveNow(c, id, p);
    if (text === shown) return;
    shown = text;
    drawCurve(cv, p, text);
    dots.replaceChildren(
      ...readCurve(text).map(([x, y]) => {
        const dot = make('div', 'fx-graph-dot');
        dot.style.left = `${x}%`;
        dot.style.top = `${100 - y}%`;
        return dot;
      }),
    );
  };
  box.show();
  adjust.all.push(box);
  adjust.live.push(box);
  curveMouse(box, {
    ring: p.ring,
    now: () => curveNow(c, id, p),
    set: (points) => changeLive(c, id, { [p.key]: writeCurve(points) }),
  });
  return box;
}

const CURVE_REACH = 9; // screen pixels: this close to a point takes hold of it

function curveMouse(box, { ring, now, set }) {
  let held = null; // { points, at, off, moved }
  const place = (ev) => {
    const r = box.getBoundingClientRect();
    return [((ev.clientX - r.left) / r.width) * 100, 100 - ((ev.clientY - r.top) / r.height) * 100];
  };
  const pointAt = (ev, points) => {
    const r = box.getBoundingClientRect();
    const [x, y] = place(ev);
    const far = points.map((p) => Math.hypot(((p[0] - x) / 100) * r.width, ((p[1] - y) / 100) * r.height));
    const at = far.indexOf(Math.min(...far));
    return far[at] <= CURVE_REACH ? at : -1;
  };
  box.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    document.activeElement?.blur(); // the keys are for the edit again
    box.setPointerCapture(ev.pointerId);
    const points = readCurve(now());
    const [x, y] = place(ev);
    const at = pointAt(ev, points);
    if (at >= 0) {
      held = { points, at, off: [points[at][0] - x, points[at][1] - y], moved: false };
      return;
    }
    commit();
    held = { ...withCurvePoint(points, [x, y], ring, curveLine(now(), ring)), off: [0, 0], moved: true };
    set(held.points);
  });
  box.addEventListener('pointermove', (ev) => {
    if (!held) return;
    if (!held.moved) commit();
    held.moved = true;
    const to = place(ev).map((v, i) => v + held.off[i]);
    set(movedCurvePoint(held.points, held.at, to));
  });
  const drop = () => {
    const { moved } = held || {};
    held = null;
    if (moved) lookChanged();
  };
  box.addEventListener('pointerup', drop);
  box.addEventListener('pointercancel', drop);
  box.addEventListener('dblclick', (ev) => {
    const points = readCurve(now());
    const at = pointAt(ev, points);
    if (at < 0) return;
    commit();
    set(withoutCurvePoint(points, at, ring));
    lookChanged();
  });
}

function drawCurve(cv, p, text) {
  const g = cv.getContext('2d');
  const { width: w, height: h } = cv;
  g.clearRect(0, 0, w, h);
  if (p.ring) drawRing(g, w, h);
  g.fillStyle = '#24243a';
  for (const part of [0.25, 0.5, 0.75]) {
    g.fillRect(part * w, 0, 1, h);
    if (!p.ring || part === 0.5) g.fillRect(0, part * h, w, 1);
  }
  const line = curveLine(text, p.ring);
  g.beginPath();
  for (let x = 0; x <= w; x += 2) g.lineTo(x, h - (line((x / w) * 100) / 100) * h);
  g.strokeStyle = p.line || '#e8e8f2';
  g.lineWidth = 3;
  g.stroke();
}

// The colors a ring curve goes along.
function drawRing(g, w, h) {
  const colors = g.createLinearGradient(0, 0, w, 0);
  for (let i = 0; i <= 12; i++) colors.addColorStop(i / 12, `hsl(${i * 30} 85% 60%)`);
  g.fillStyle = colors;
  g.globalAlpha = 0.16;
  g.fillRect(0, 0, w, h);
  g.globalAlpha = 1;
  g.fillRect(0, h - 8, w, 8);
}
