'use strict';
// Keyframes in the Adjust panel: the diamond beside every control, and under a
// keyframed control its lane, which is the clip from start to end with a diamond
// for each keyframe. Drag one sideways to change when, up or down to change how
// much; right-click it to choose how it moves on to the next.

// The media time the Adjust panel shows and changes: the playhead, kept inside the clip.
function adjustTime(c) {
  const t = mediaTime(c, snapFrame(tl.playhead));
  return Math.max(c.in, Math.min(c.out - frameDur(), t));
}

const effectOf = (c, id) => c.effects.find((e) => e.id === id);

function toggleKey(c, id, p) {
  const e = effectOf(c, id);
  const t = adjustTime(c);
  const here = keyAt(e, p.key, t);
  const v = valueAt(e, p, t);
  changeEffects(
    c,
    here
      ? withKeys(
          c.effects,
          id,
          p.key,
          keysOf(e, p.key).filter((k) => k !== here),
          v,
        )
      : withKey(c.effects, id, p.key, t, v),
  );
}

function keyButton(c, id, p) {
  const b = make('button', 'fx-key');
  b.title = 'Keyframe: click to set or remove one at the playhead · right-click for more';
  b.addEventListener('click', () => toggleKey(c, id, p));
  b.show = () => {
    const e = effectOf(c, id);
    b.classList.toggle('keyed', isKeyed(e, p.key));
    b.classList.toggle('here', !!keyAt(e, p.key, adjustTime(c)));
  };
  b.show();
  return b;
}

// The right-click menu of a control: ready-made moves and clearing up.
function keyMenu(ev, c, id, p) {
  ev.preventDefault();
  const e = effectOf(c, id);
  const keys = keysOf(e, p.key);
  const end = c.out - frameDur();
  const put = (list) => changeEffects(c, withKeys(c.effects, id, p.key, list, valueAt(e, p, adjustTime(c))));
  const sweep = (a, b) =>
    put([
      { t: c.in, v: a, ease: 'linear' },
      { t: end, v: b, ease: 'linear' },
    ]);
  const now = valueAt(e, p, adjustTime(c));
  const items = [
    { heading: p.label },
    {
      label: keyAt(e, p.key, adjustTime(c)) ? 'Remove keyframe here' : 'Set keyframe here',
      action: () => toggleKey(c, id, p),
    },
  ];
  if (p.type === 'number') {
    const say = (v) => `${shortNumber(p, v)}${p.unit}`;
    items.push(
      { line: true },
      { heading: 'Over the whole clip' },
      { label: `${say(p.min)} to ${say(p.max)}`, action: () => sweep(p.min, p.max) },
      { label: `${say(p.max)} to ${say(p.min)}`, action: () => sweep(p.max, p.min) },
      { label: `${say(now)} to ${say(p.max)}`, disabled: now === p.max, action: () => sweep(now, p.max) },
    );
  }
  if (keys.length) {
    items.push(
      { line: true },
      { label: 'Play backwards', disabled: keys.length < 2, action: () => put(reversedKeys(keys)) },
      { label: 'Remove all keyframes', action: () => put([]) },
    );
  }
  openMenu(ev.clientX, ev.clientY, items);
}

// The menu of one keyframe.
function easeMenu(ev, c, id, p, i) {
  ev.preventDefault();
  ev.stopPropagation();
  const keys = keysOf(effectOf(c, id), p.key);
  const put = (list) => changeEffects(c, withKeys(c.effects, id, p.key, list, keys[i].v));
  openMenu(ev.clientX, ev.clientY, [
    { heading: 'On to the next keyframe' },
    ...EASES.map(([ease, label]) => ({
      label,
      checked: keys[i].ease === ease,
      action: () => put(keys.map((k, n) => (n === i ? { ...k, ease } : k))),
    })),
    { line: true },
    { label: 'Use for all of these', action: () => put(keys.map((k) => ({ ...k, ease: keys[i].ease }))) },
    { label: 'Remove keyframe', action: () => put(keys.filter((k, n) => n !== i)) },
  ]);
}

// ---------- The lane ----------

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
    x: (t) => ((t - c.in) / clipLen(c)) * 100,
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
  for (let i = 0; i <= 120; i++) times.push(c.in + (i / 120) * clipLen(c));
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
    else programSeek(c.start + (keys[i].t - c.in));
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
    const start = r.left + ((k.t - c.in) / clipLen(c)) * r.width;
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

// ---------- On the timeline ----------

// Small marks along the bottom of a clip, one for each moment with a keyframe.
function keyMarks(c) {
  const times = new Set();
  for (const e of c.effects) {
    for (const k of Object.values(e.keys || {}).flat()) times.add(+k.t.toFixed(3));
  }
  return [...times]
    .filter((t) => t >= c.in - KEY_NEAR && t <= c.out)
    .map((t) => {
      const m = make('div', 'key-mark');
      m.style.left = `${((t - c.in) / clipLen(c)) * 100}%`;
      return m;
    });
}

// Moves the playhead to the selected clip's (or linked pair's) next (1) or previous (-1) keyframe.
function goToKey(dir) {
  const now = tl.playhead;
  const times = adjustedClips().flatMap((c) => {
    const keys = c.effects.flatMap((e) => Object.values(e.keys || {}).flat());
    return keys.map((k) => snapFrame(c.start + (k.t - c.in)));
  });
  const ahead = times.filter((t) => (dir > 0 ? t > now + KEY_NEAR : t < now - KEY_NEAR));
  if (!ahead.length) return;
  setMode('timeline');
  programSeek(dir > 0 ? Math.min(...ahead) : Math.max(...ahead));
  followPlayhead();
}
