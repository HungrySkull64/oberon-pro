'use strict';
// The frame on the picture around the text, shape or cut being adjusted: drag it
// to move, its handles to resize, and the one on top to turn. The sums are in box.js.

const HANDLES = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => [x, y])).filter(([x, y]) => x || y);

const MIDDLE_PULL = 8; // pixels on screen
const unitsPerPixel = () => unitFrame(project).w / canvas.getBoundingClientRect().width;

// The box of effect e, which has the values p.
function boxOf(e, p) {
  const { x, y, w, turn } = EFFECT_BY_TYPE.get(e.type).frame;
  const h = e.type === 'text' ? textLayout(p).h : p.h;
  return { x: p[x], y: p[y], w: p[w], h, turn: p[turn] };
}

// The values that give effect e the box `to`, when it had `from` and the values p.
// Pulling a corner of text makes the letters larger; pulling a side, the lines longer.
function boxValues(e, p, from, to) {
  const { frame } = EFFECT_BY_TYPE.get(e.type);
  const changed = {};
  for (const [name, key] of Object.entries(frame)) if (name in to && to[name] !== from[name]) changed[key] = to[name];
  if (frame.size && to.h !== from.h) changed[frame.size] = (p[frame.size] * to.w) / from.w;
  return Object.fromEntries(
    Object.entries(changed).map(([key, v]) => [key, clampParam(effectParam(e.type, key), Math.round(v * 10) / 10)]),
  );
}

// How the frame around effect e of clip c goes along with a subject: only what the clip is does.
const frameCarry = (c, e) => (isLayerKind(e) ? carryOf(c, tl.playhead) : NOT_CARRIED);

// The mouse as a place on clip c's picture, for effect e: in project pixels from its middle.
function placeOnClip(c, e, ev) {
  const { w, h } = unitFrame(project);
  const r = canvas.getBoundingClientRect();
  const frame = [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height];
  const [u, v] = frameToPicture(clipPlacement(c, tl.playhead), frame, w, h);
  const { x, y, scale } = frameCarry(c, e);
  return [((u - 0.5) * w - x) / scale, ((v - 0.5) * h - y) / scale];
}

const madeBox = (c, t) => {
  const e = madeEffect(c);
  return boxOf(e, paramsAt(e, mediaTime(c, t)));
};

// The top text or shape under the mouse, if it can be changed.
function madeClipAt(ev) {
  if (view.mode !== 'timeline' || prog.playing) return undefined;
  const clips = layersAt(tl.playhead).map((l) => l.clip);
  return clips
    .reverse()
    .find((c) => isMade(c) && unlocked(c) && inBox(madeBox(c, tl.playhead), placeOnClip(c, madeEffect(c), ev)));
}

function pickMade(c) {
  adjust.focus = madeEffect(c).id;
  pickClip(c);
}

const shapeFrame = {
  el: make('div', 'shape-frame'),
  middles: { x: make('div', 'shape-middle across'), y: make('div', 'shape-middle down') },
  drag: null,

  // The clip and effect the frame is around, if any: the effect last touched, or
  // else what the clip is.
  now() {
    const c = adjustedClips().find((x) => trackKind(x.track) === 'video');
    if (!c || view.mode !== 'timeline' || !isAt(c, tl.playhead)) return null;
    const touched = effectOf(c, adjust.focus);
    if (touched?.on && EFFECT_BY_TYPE.get(touched.type).frame) return { c, e: touched };
    return isMade(c) && !(touched && spotOf(touched)) ? { c, e: madeEffect(c) } : null;
  },

  show() {
    const now = this.now();
    this.el.hidden = !now;
    if (!now) return;
    const { c, e } = now;
    const { w, h } = unitFrame(project);
    const at = clipPlacement(c, tl.playhead);
    const box = boxOf(e, paramsAt(e, adjustTime(c)));
    const carry = frameCarry(c, e);
    const k = (at.scale / 100 / unitsPerPixel()) * carry.scale;
    const [x, y] = [box.x * carry.scale + carry.x, box.y * carry.scale + carry.y];
    spots.put(this.el, pictureToFrame(at, [0.5 + x / w, 0.5 + y / h], w, h), $('screen'));
    this.el.style.width = `${box.w * k}px`;
    this.el.style.height = `${box.h * k}px`;
    this.el.style.transform = `translate(-50%, -50%) rotate(${box.turn + at.rotation}deg)`;
    this.el.classList.toggle('text', e.type === 'text');
  },

  // Starts a drag: of the whole thing, of a handle ([x, y], see resizedBox) or of 'turn'.
  grab(ev, what) {
    const { c, e } = this.now();
    const values = { ...paramsAt(e, adjustTime(c)) };
    this.drag = { c, e, what, values, box: boxOf(e, values), from: placeOnClip(c, e, ev), at: ev, moved: false };
    this.drag.pulls = tl.snap && frameCarry(c, e) === NOT_CARRIED; // the middle of the picture
    $('screen').setPointerCapture(ev.pointerId);
  },

  move(ev) {
    const { c, e, what, values, box, from, at, pulls } = this.drag;
    if (!this.drag.moved && Math.hypot(ev.clientX - at.clientX, ev.clientY - at.clientY) < 3) return;
    if (!this.drag.moved) commit();
    this.drag.moved = true;
    const to = placeOnClip(c, e, ev);
    const by = [to[0] - from[0], to[1] - from[1]];
    let next;
    if (what === 'move') next = movedBox(box, by, pulls ? MIDDLE_PULL * unitsPerPixel() : 0);
    else if (what === 'turn') next = { ...box, turn: turnToward(box, to, ev.shiftKey) };
    else next = resizedBox(box, what, by, e.type === 'text' || !ev.shiftKey);
    this.showMiddles(what === 'move' && pulls ? next : null);
    changeLive(c, e.id, boxValues(e, values, box, next));
  },

  // Lines through the middle of the picture while something sits on it.
  showMiddles(box) {
    for (const [side, line] of Object.entries(this.middles)) {
      line.hidden = !box || box[side] !== 0;
      if (!line.hidden) spots.put(line, side === 'x' ? [0.5, 0] : [0, 0.5]);
    }
  },

  drop() {
    const { c, what, moved, at } = this.drag;
    this.drag = null;
    this.showMiddles(null);
    if (moved) lookChanged();
    // A plain click picks what is on top, also when something below it was picked.
    const top = !moved && what === 'move' && madeClipAt(at);
    if (top && top !== c) pickMade(top);
  },
};

function buildShapeFrame() {
  const { el, middles } = shapeFrame;
  for (const [x, y] of HANDLES) {
    const handle = make('div', `shape-handle ${x && y ? 'corner' : x ? 'side' : 'end'}`);
    handle.style.left = `${(x + 1) * 50}%`;
    handle.style.top = `${(y + 1) * 50}%`;
    handle.title = x && y ? 'Drag to resize (Shift: freely)' : 'Drag to stretch';
    handle.grab = [x, y];
    el.append(handle);
  }
  const turn = make('div', 'shape-handle turn');
  turn.title = 'Drag to turn (Shift: in steps)';
  turn.grab = 'turn';
  el.append(turn);
  $('frame').append(middles.x, middles.y);
  $('screen').append(el); // not in the frame, which would hide what sticks out of it
  el.hidden = middles.x.hidden = middles.y.hidden = true;
}
buildShapeFrame();

// Before the viewer's own dragging (zoom.js), which looks around the picture.
$('screen').addEventListener(
  'pointerdown',
  (ev) => {
    if (ev.button !== 0 || ev.target === spots.dot || picking.on || areaEdit.el.contains(ev.target)) return;
    const onFrame = shapeFrame.el.contains(ev.target);
    const made = onFrame ? null : madeClipAt(ev);
    if (!onFrame && !made) return;
    ev.stopPropagation();
    if (made) pickMade(made);
    if (shapeFrame.now()) shapeFrame.grab(ev, ev.target.grab || 'move');
  },
  true,
);
$('screen').addEventListener('pointermove', (ev) => {
  if (shapeFrame.drag) shapeFrame.move(ev);
});
for (const end of ['pointerup', 'pointercancel']) {
  $('screen').addEventListener(end, () => {
    if (shapeFrame.drag) shapeFrame.drop();
  });
}

// Double-clicking text edits its words; elsewhere it fits the picture (zoom.js).
$('screen').addEventListener(
  'dblclick',
  (ev) => {
    const now = !picking.on && shapeFrame.now();
    if (!now || !inBox(boxOf(now.e, paramsAt(now.e, adjustTime(now.c))), placeOnClip(now.c, now.e, ev))) return;
    ev.stopPropagation();
    if (now.e.type === 'text') editWords();
  },
  true,
);
