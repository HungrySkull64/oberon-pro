'use strict';
// A keyframed control's lane in the Adjust panel: the clip from start to end with
// a diamond for each keyframe. Drag one sideways to change when, up or down to
// change how much; right-click it to choose how it moves on to the next.

// The values a lane covers from bottom to top: the slider's, or more if a keyframe goes beyond.
function laneRange(p, keys) {
  const vs = keys.map((k) => k.v);
  return [Math.min(p.min, ...vs), Math.max(p.max, ...vs)];
}

function keyLane(c, id, p, onLive) {
  const lane = make('div', `fx-lane ${p.type}`);
  const curve = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  curve.setAttribute('viewBox', '0 0 100 100');
  curve.setAttribute('preserveAspectRatio', 'none');
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  curve.append(line);
  const head = make('div', 'fx-lane-head');
  const place = {
    x: (t) => ((t - c.in) / (c.out - c.in)) * 100,
    y: (v, keys) => {
      if (p.type !== 'number') return 50;
      const [lo, hi] = laneRange(p, keys);
      return 92 - alongOf({ ...p, min: lo, max: hi }, v) * 84;
    },
  };
  lane.append(curve, head);
  lane.dots = keysOf(effectOf(c, id), p.key).map((k, i) =>
    keyDot(c, id, p, i, lane, () => {
      draw();
      onLive();
    }),
  );
  lane.append(...lane.dots);
  const draw = () => {
    const e = effectOf(c, id);
    const keys = keysOf(e, p.key);
    keys.forEach((k, i) => {
      lane.dots[i].style.left = `${place.x(k.t)}%`;
      lane.dots[i].style.top = `${place.y(k.v, keys)}%`;
      if (p.type === 'color') lane.dots[i].style.background = k.v;
      lane.dots[i].classList.toggle('outside', k.t < c.in - KEY_NEAR || k.t > c.out + KEY_NEAR);
    });
    if (p.type === 'number') line.setAttribute('points', curvePoints(c, e, p, place, keys));
  };
  lane.show = () => {
    const x = place.x(mediaTime(c, tl.playhead));
    head.hidden = x < 0 || x > 100;
    head.style.left = `${x}%`;
  };
  lane.title = 'Double-click to add a keyframe';
  lane.addEventListener('dblclick', (ev) => {
    if (ev.target.classList.contains('fx-dot-key')) return;
    const t = laneTime(c, lane, ev.clientX);
    changeEffects(c, withKey(c.effects, id, p.key, t, valueAt(effectOf(c, id), p, t)));
  });
  draw();
  lane.show();
  return lane;
}

function curvePoints(c, e, p, place, keys) {
  const times = keys.flatMap((k) => [k.t - 1e-4, k.t]).filter((t) => t >= c.in && t <= c.out);
  for (let i = 0; i <= 120; i++) times.push(c.in + (i / 120) * (c.out - c.in));
  const point = (t) => `${place.x(t).toFixed(2)},${place.y(valueAt(e, p, t), keys).toFixed(2)}`;
  return times
    .sort((a, b) => a - b)
    .map(point)
    .join(' ');
}

// The media time under the mouse, on a frame of the timeline.
function laneTime(c, lane, clientX) {
  const r = lane.getBoundingClientRect();
  const along = Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * clipLen(c);
  return Math.min(c.out - frameDur(), mediaTime(c, snapFrame(c.start + along)));
}

function keyDot(c, id, p, i, lane, onLive) {
  const dot = make('div', 'fx-dot-key');
  dot.title = 'Drag to change when and how much (Shift: one at a time) · right-click to choose how it moves on';
  dot.addEventListener('contextmenu', (ev) => easeMenu(ev, c, id, p, i));
  let from = null;
  dot.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    dot.setPointerCapture(ev.pointerId);
    const keys = keysOf(effectOf(c, id), p.key);
    from = { x: ev.clientX, y: ev.clientY, keys, range: p.type === 'number' ? laneRange(p, keys) : null, moved: false };
  });
  dot.addEventListener('pointermove', (ev) => {
    if (!from) return;
    if (!from.moved && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 3) return;
    if (!from.moved) commit();
    from.moved = true;
    const next = draggedKey(c, p, i, from, lane, ev);
    c.effects = withKeys(
      c.effects,
      id,
      p.key,
      from.keys.map((k, n) => (n === i ? next : k)),
    );
    onLive();
  });
  const drop = () => {
    if (!from) return;
    const { moved, keys } = from;
    from = null;
    if (moved) lookChanged();
    else programSeek(timeOfMedia(c, keys[i].t));
  };
  dot.addEventListener('pointerup', drop);
  dot.addEventListener('pointercancel', drop);
  return dot;
}

// Where keyframe i goes for the mouse at `ev`: never past the ones beside it.
function draggedKey(c, p, i, from, lane, ev) {
  const k = from.keys[i];
  const r = lane.getBoundingClientRect();
  const dx = ev.clientX - from.x;
  const dy = ev.clientY - from.y;
  const sideways = Math.abs(dx) >= Math.abs(dy);
  const next = { ...k };
  if (Math.abs(dx) >= 3 && !(ev.shiftKey && !sideways)) {
    const start = r.left + ((k.t - c.in) / (c.out - c.in)) * r.width;
    const lo = i ? from.keys[i - 1].t + frameDur() : -Infinity;
    const hi = i < from.keys.length - 1 ? from.keys[i + 1].t - frameDur() : Infinity;
    next.t = Math.max(lo, Math.min(hi, laneTime(c, lane, start + dx)));
  }
  if (from.range && Math.abs(dy) >= 3 && !(ev.shiftKey && sideways)) {
    const [min, max] = from.range;
    const range = { ...p, min, max };
    const along = alongOf(range, k.v) - dy / (r.height * 0.84);
    next.v = clampParam(p, valueAlong(range, Math.max(0, Math.min(1, along))));
  }
  return next;
}
