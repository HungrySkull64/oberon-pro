'use strict';
// The spot on the picture: a handle for where an effect sits (the middle of a twirl,
// a moved picture, the area an effect is kept to), so it can be dragged in place.
// It belongs to the effect last touched in the Adjust panel.

// Which two controls the spot moves, and in what: '%' of the clip's picture, or
// project pixels from the middle. Or `loops`: it moves a drawn area.
function spotOf(e) {
  const def = EFFECT_BY_TYPE.get(e.type);
  if (e.params.area === 'drawn' && e.params.areaPath) return { loops: true, area: true };
  if (AREA_CONTROLS[e.params.area]?.includes('areaX')) return { x: 'areaX', y: 'areaY', unit: '%', area: true };
  if (e.type === 'transform') return { x: 'x', y: 'y', unit: 'px' };
  const places = def.params.some((p) => p.key === 'x' && p.label === 'Center across');
  return places ? { x: 'x', y: 'y', unit: '%' } : null;
}

// From a place on a clip's picture (0..1 each way) to one in the frame, and back,
// following how the clip is moved, resized and turned.
function pictureToFrame(at, [u, v], w, h) {
  const a = (at.rotation * Math.PI) / 180;
  const x = (u - 0.5) * w * (at.scale / 100);
  const y = (v - 0.5) * h * (at.scale / 100);
  return [0.5 + (at.x + x * Math.cos(a) - y * Math.sin(a)) / w, 0.5 + (at.y + x * Math.sin(a) + y * Math.cos(a)) / h];
}
function frameToPicture(at, [u, v], w, h) {
  const a = (at.rotation * Math.PI) / 180;
  const k = Math.max(1e-3, at.scale / 100);
  const x = (u - 0.5) * w - at.x;
  const y = (v - 0.5) * h - at.y;
  return [0.5 + (x * Math.cos(a) + y * Math.sin(a)) / k / w, 0.5 + (y * Math.cos(a) - x * Math.sin(a)) / k / h];
}

const spots = {
  dot: make('div', 'fx-spot'),
  outline: make('div', 'fx-spot-area'),
  // The clip, effect and spot being shown, if any.
  now() {
    const c = adjustedClips().find((x) => trackKind(x.track) === 'video') || gradedClip();
    if (!c || view.mode !== 'timeline' || tl.playhead < c.start || tl.playhead >= clipEnd(c)) return null;
    const placed = c.effects.filter((e) => e.on && EFFECT_BY_TYPE.get(e.type) && spotOf(e));
    const e = placed.find((x) => x.id === adjust.focus);
    return e ? { c, e, spot: spotOf(e) } : null;
  },
  show() {
    const now = this.now();
    this.dot.hidden = !now || !!areaDraw.now;
    this.outline.hidden = !now || !now.spot.area || !!now.spot.loops; // area-edit.js shows those
    if (!now) return;
    const { c, e, spot } = now;
    const p = paramsAt(e, adjustTime(c));
    const at = clipPlacement(c, tl.playhead);
    const { w, h } = unitFrame(project);
    const [x, y] = spot.loops ? loopsMiddle(readLoops(p.areaPath)) : [p[spot.x], p[spot.y]];
    const place = spot.unit === 'px' ? [0.5 + p.x / w, 0.5 + p.y / h] : pictureToFrame(at, [x / 100, y / 100], w, h);
    this.put(this.dot, place);
    this.dot.title = `${EFFECT_BY_TYPE.get(e.type).name}: drag to move it`;
    if (spot.area && !spot.loops) this.drawArea(p, at, place);
  },
  // Puts something on the picture, wherever zooming has taken it. `within`: what it
  // is in on the page.
  put(el, [u, v], within = $('frame')) {
    const box = within.getBoundingClientRect();
    const r = canvas.getBoundingClientRect();
    el.style.left = `${r.left - box.left + u * r.width}px`;
    el.style.top = `${r.top - box.top + v * r.height}px`;
  },
  drawArea(p, at, place) {
    const r = canvas.getBoundingClientRect();
    const size = at.scale / 100;
    this.put(this.outline, place);
    this.outline.className = `fx-spot-area ${p.area}`;
    this.outline.style.width = `${(p.area === 'side' ? 3 : p.areaW / 100) * r.width * size}px`;
    this.outline.style.height = `${p.area === 'side' ? 0 : (p.areaH / 100) * r.height * size}px`;
    this.outline.style.transform = `translate(-50%, -50%) rotate(${p.areaTurn + at.rotation}deg)`;
  },
  // Moves the spot under the mouse.
  drag(ev) {
    const now = this.now();
    if (!now) return;
    const { c, e, spot } = now;
    const { w, h } = unitFrame(project);
    const r = canvas.getBoundingClientRect();
    const frame = [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height];
    const round = (x) => Math.round(x * 10) / 10;
    let to = [Math.round((frame[0] - 0.5) * w), Math.round((frame[1] - 0.5) * h)];
    if (spot.unit !== 'px') to = frameToPicture(clipPlacement(c, tl.playhead), frame, w, h).map((x) => round(x * 100));
    if (spot.loops) {
      const area = readLoops(paramsAt(e, adjustTime(c)).areaPath);
      const from = loopsMiddle(area);
      changeLive(c, e.id, { areaPath: writeLoops(movedLoops(area, [to[0] - from[0], to[1] - from[1]])) });
      return;
    }
    const value = (key, v) => clampParam(effectParam(e.type, key), v);
    changeLive(c, e.id, { [spot.x]: value(spot.x, to[0]), [spot.y]: value(spot.y, to[1]) });
  },
};

$('frame').append(spots.outline, spots.dot);
spots.dot.hidden = spots.outline.hidden = true;
let spotDrag = null;
spots.dot.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  ev.stopPropagation(); // not looking around the picture
  spots.dot.setPointerCapture(ev.pointerId);
  spotDrag = { moved: false };
});
spots.dot.addEventListener('pointermove', (ev) => {
  if (!spotDrag) return;
  if (!spotDrag.moved) commit();
  spotDrag.moved = true;
  spots.drag(ev);
});
const letSpotGo = () => {
  if (spotDrag && spotDrag.moved) lookChanged();
  spotDrag = null;
};
spots.dot.addEventListener('pointerup', letSpotGo);
spots.dot.addEventListener('pointercancel', letSpotGo);
spots.dot.addEventListener('dblclick', (ev) => ev.stopPropagation());
