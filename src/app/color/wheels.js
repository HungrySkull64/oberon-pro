'use strict';
// The color wheels in the Adjust panel: drag the dot toward a color to tint the
// shadows, midtones, highlights or everything, and the slider under it to light
// them. Colors lie as on the Color scope (scopes.js), so a tint moves both alike.

const WHEEL_SIZE = 176;
let wheelPicture = null;

// How a tint across x and up y (-1..1) looks around a grey.
const tintColor = (x, y, grey = 0.5) =>
  [1.5748 * y, -0.1873 * x - 0.4681 * y, 1.8556 * x].map((v) => Math.round(255 * (grey + v * 0.3)));

function drawWheel() {
  const cv = sized(WHEEL_SIZE, WHEEL_SIZE);
  const g = cv.getContext('2d');
  const px = g.createImageData(WHEEL_SIZE, WHEEL_SIZE);
  const mid = WHEEL_SIZE / 2;
  for (let i = 0; i < WHEEL_SIZE * WHEEL_SIZE; i++) {
    const x = ((i % WHEEL_SIZE) + 0.5 - mid) / mid;
    const y = (mid - Math.floor(i / WHEEL_SIZE) - 0.5) / mid;
    const r = Math.hypot(x, y);
    if (r > 1) continue;
    const rim = r > 0.9;
    const color = rim ? tintColor(x / r, y / r, 0.55) : tintColor(x * 0.6, y * 0.6, 0.17);
    px.data.set([...color, 255 * Math.min(1, (1 - r) * mid)], i * 4);
  }
  g.putImageData(px, 0, 0);
  return cv;
}

function wheelsFace(c, e, def) {
  const face = make('div', 'wh-face');
  for (const [k, name] of WHEELS) {
    const params = ['X', 'Y', 'L'].map((end) => effectParam(def.type, k + end));
    const one = sayAs(make('div', 'wh-one'), name);
    one.setAttribute('role', 'group');
    one.append(wheelHead(c, e.id, name, params), wheel(c, e.id, k, name));
    one.append(...effectControl(c, e, params[2]));
    face.append(one);
  }
  return [matchRow(c, e), face];
}

// The wheel's name, a diamond that keyframes its dot, and a way back to the middle.
function wheelHead(c, id, name, params) {
  const head = make('div', 'wh-head');
  const key = keyButton(c, id, params[0], () => toggleKeys(c, id, params.slice(0, 2)));
  sayAs(key, `Keyframe for the tint of ${name}`);
  key.title = 'Keyframe this tint: click to set or remove one at the playhead';
  adjust.all.push(key);
  adjust.live.push(key);
  const reset = iconButton('↺', 'Back to the start', () => {
    commit();
    changeLive(c, id, Object.fromEntries(params.map((p) => [p.key, p.v])));
    lookChanged();
  });
  sayAs(reset, `Reset ${name}`);
  head.append(key, make('span', '', name), reset);
  return head;
}

// Sets a keyframe at the playhead on all of these controls, or removes it from all.
function toggleKeys(c, id, params) {
  const e = effectOf(c, id);
  const t = adjustTime(c);
  const here = !!keyAt(e, params[0].key, t);
  const effects = params.reduce((list, p) => {
    const v = valueAt(e, p, t);
    if (!here) return withKey(list, id, p.key, t, v);
    const left = keysOf(e, p.key).filter((k) => Math.abs(k.t - t) >= KEY_NEAR);
    return withKeys(list, id, p.key, left, v);
  }, c.effects);
  changeEffects(c, effects);
}

function wheel(c, id, k, name) {
  wheelPicture ||= drawWheel();
  const box = make('div', 'wh-wheel');
  box.title = `Drag to tint the ${name === 'Everything' ? 'whole picture' : name.toLowerCase()} (Shift: finer). Double-click to undo the tint`;
  const cv = sized(WHEEL_SIZE, WHEEL_SIZE);
  cv.getContext('2d').drawImage(wheelPicture, 0, 0);
  const dot = make('div', 'fx-graph-dot');
  box.append(cv, dot);
  const now = () => {
    const p = paramsAt(effectOf(c, id), adjustTime(c));
    return [p[`${k}X`] ?? 0, p[`${k}Y`] ?? 0];
  };
  box.show = () => {
    const [x, y] = now();
    const r = Math.max(1, Math.hypot(x, y) / 100);
    dot.style.left = `${50 + (x / r) * 0.5}%`;
    dot.style.top = `${50 - (y / r) * 0.5}%`;
  };
  box.show();
  adjust.all.push(box);
  adjust.live.push(box);
  const set = ([x, y]) => changeLive(c, id, { [`${k}X`]: Math.round(x), [`${k}Y`]: Math.round(y) });
  wheelMouse(box, now, set);
  return box;
}

const WHEEL_EASE = 0.5; // the dot moves half as far as the mouse, for a light touch

function wheelMouse(box, now, set) {
  let held = null;
  box.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    document.activeElement?.blur(); // the keys are for the edit again
    box.setPointerCapture(ev.pointerId);
    held = { at: now(), x: ev.clientX, y: ev.clientY, moved: false };
  });
  box.addEventListener('pointermove', (ev) => {
    if (!held || (ev.clientX === held.x && ev.clientY === held.y)) return;
    if (!held.moved) commit();
    held.moved = true;
    const scale = (WHEEL_EASE * (ev.shiftKey ? 0.2 : 1) * 200) / box.clientWidth;
    held.at = [held.at[0] + (ev.clientX - held.x) * scale, held.at[1] - (ev.clientY - held.y) * scale];
    const far = Math.max(1, Math.hypot(...held.at) / 100);
    held.at = held.at.map((v) => v / far);
    Object.assign(held, { x: ev.clientX, y: ev.clientY });
    set(held.at);
  });
  const drop = () => {
    const { moved } = held || {};
    held = null;
    if (moved) lookChanged();
  };
  box.addEventListener('pointerup', drop);
  box.addEventListener('pointercancel', drop);
  box.addEventListener('dblclick', () => {
    commit();
    set([0, 0]);
    lookChanged();
  });
}
