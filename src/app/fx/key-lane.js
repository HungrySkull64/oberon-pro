'use strict';
// A keyframed control's lane in the Adjust panel: the clip from start to end with
// a diamond for each keyframe. Press or drag in it to move the playhead, and the
// preview with it (key-drag.js); right-click a diamond to choose how it moves on.

// The values a lane covers from bottom to top: the slider's, or more if a keyframe goes beyond.
function laneRange(p, keys) {
  const vs = keys.map((k) => k.v);
  return [Math.min(p.min, ...vs), Math.max(p.max, ...vs)];
}

// `params`: the controls it is for. Those that are always keyframed together, as the two
// ways a color wheel's dot goes, share one lane, which only shows when.
function keyLane(c, id, params) {
  const [p] = params;
  const flat = p.type !== 'number' || params.length > 1;
  const lane = make('div', `fx-lane${flat ? ' flat' : ''}`);
  const curve = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  curve.setAttribute('viewBox', '0 0 100 100');
  curve.setAttribute('preserveAspectRatio', 'none');
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  curve.append(line);
  const head = make('div', 'fx-lane-head');
  const place = {
    x: (t) => alongClip(c, t) * 100,
    y: (v, keys) => {
      if (flat) return 50;
      const [lo, hi] = laneRange(p, keys);
      return 92 - alongOf({ ...p, min: lo, max: hi }, v) * 84;
    },
  };
  lane.append(curve, head);
  let dots = [];
  const draw = () => {
    const e = effectOf(c, id);
    const keys = keysOf(e, p.key);
    if (dots.length !== keys.length) {
      for (const dot of dots) dot.remove();
      dots = keys.map((k, i) => keyDot(c, id, params, i, lane));
      lane.append(...dots);
    }
    keys.forEach((k, i) => {
      dots[i].style.left = `${place.x(k.t)}%`;
      dots[i].style.top = `${place.y(k.v, keys)}%`;
      if (p.type === 'color') dots[i].style.backgroundColor = k.v;
      dots[i].classList.toggle('outside', k.t < c.in - KEY_NEAR || k.t > c.out + KEY_NEAR);
    });
    if (!flat) line.setAttribute('points', curvePoints(c, e, p, place, keys));
  };
  // Where the playhead is, and which keyframe it is on.
  lane.show = () => {
    const x = place.x(pictureTime(c, tl.playhead));
    head.hidden = x < 0 || x > 100;
    head.style.left = `${x}%`;
    const e = effectOf(c, id);
    const here = keysOf(e, p.key).indexOf(keyAt(e, p.key, adjustTime(c)));
    dots.forEach((dot, i) => dot.classList.toggle('here', i === here && !head.hidden));
  };
  // The same after a change to the keyframes.
  lane.redraw = () => {
    draw();
    lane.show();
  };
  laneMouse(c, id, params, lane);
  lane.redraw();
  adjust.live.push(lane);
  adjust.all.push({ show: lane.redraw });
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
