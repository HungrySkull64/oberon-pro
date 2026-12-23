'use strict';
// The mouse and the keys while a subject is picked (picking.js): pointing at something
// shows what a click there would add, or take away with Alt held; the wheel asks for a
// smaller or larger piece. Dragging draws a box around something, or paints with the brush.

const DRAG_LEAST = 5; // pixels before a click is a box
const BRUSH = { least: 0.004, most: 0.15, step: 1.25 }; // its radius, of the picture's width

const pickMouse = {
  from: null, // the event that pressed the button
  at: null, // where it is on the picture
  alt: false,
  size: undefined, // which size of piece was asked for with the wheel (picks.js)
  sizedAt: null, // where that was
  stroke: null, // the outline painted so far, and
  last: null, // the place it got to
};

// Alt does the other of adding and taking away.
const takesAway = () => pickTools.away !== pickMouse.alt;
const pickedAt = (place) => picking.outlines.find((o) => isInside(o, place));

// ---------- Lighting up what a click would do ----------

const canLightUp = () =>
  picking.on && !picking.following && !picking.busy && !pickMouse.from && !pickTools.brush && picking.frame !== null;

// Is what lit up still what is under the mouse?
const hoverFits = (hover, place, away) =>
  !!hover && hover.away === away && hover.thing.size === pickMouse.size && isInside(hover.outline, place);

// What a click would add or take away where the mouse is, or null for nothing.
function thingUnderMouse() {
  const { at, size } = pickMouse;
  const away = takesAway();
  const picked = at && pickedAt(at);
  if (!at || !!picked !== away) return null;
  if (hoverFits(picking.hover, at, away)) return picking.hover.thing;
  return away ? pieceAt(at, size, picked) : thingAt(at, size);
}

// The part of an outline that is picked, as only that can be taken away.
const onlyPicked = (outline) => {
  const picked = outlineAround(picking.outlines);
  return outline.map((level, i) => Math.min(level, picked[i]));
};

const lightUp = newestWins(async () => {
  if (!canLightUp()) return;
  const thing = thingUnderMouse();
  if (thing === (picking.hover?.thing ?? null)) return;
  const away = takesAway();
  try {
    const found = thing && (await findThings([thing]));
    if (!canLightUp() || (thing && !found)) return;
    picking.hover = found && { thing, away, outline: away ? onlyPicked(found[0]) : found[0] };
    drawPicking();
  } catch (e) {
    pickingFailed(e);
  }
});

function clickAt(place) {
  const away = takesAway();
  if (picking.busy || !!pickedAt(place) !== away) return;
  const { hover } = picking;
  const { size } = pickMouse;
  const seen = hoverFits(hover, place, away);
  if (away) {
    const { outline } = hover || {};
    changePick(() => (seen ? withoutOutline(outline) : withoutThing(pieceAt(place, size, pickedAt(place)))));
  } else changePick(() => withThing(seen ? hover.thing : thingAt(place, size)));
  forgetSize();
}

function forgetSize() {
  Object.assign(pickMouse, { size: undefined, sizedAt: null });
}

// ---------- The box and the brush ----------

const isBox = (from, to) => Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY) >= DRAG_LEAST;

function showPickBox(from, to) {
  const box = $('su-box');
  box.hidden = !from;
  if (!from) return;
  const r = $('subject').getBoundingClientRect();
  box.style.left = `${Math.min(from.clientX, to.clientX) - r.left}px`;
  box.style.top = `${Math.min(from.clientY, to.clientY) - r.top}px`;
  box.style.width = `${Math.abs(to.clientX - from.clientX)}px`;
  box.style.height = `${Math.abs(to.clientY - from.clientY)}px`;
}

function boxDrawn(a, b) {
  const thing = thingInBox(a, b);
  if (!takesAway()) changePick(() => withThing(thing));
  else if (picking.outlines.length) changePick(() => withoutThing(thing));
}

function showBrush(ev) {
  const ring = $('su-ring');
  const on = pickTools.brush && ev && pickView.place(ev) && !picking.following;
  ring.hidden = !on;
  if (!on) return;
  const r = $('subject').getBoundingClientRect();
  const across = 2 * pickTools.radius * pickView.canvas.getBoundingClientRect().width;
  ring.style.width = ring.style.height = `${across}px`;
  ring.style.left = `${ev.clientX - r.left}px`;
  ring.style.top = `${ev.clientY - r.top}px`;
}

function paintTo(place) {
  const { width, height } = pickView.canvas;
  pickMouse.stroke ||= new Uint8Array(OUTLINE_SIDE ** 2);
  paintStroke(pickMouse.stroke, pickMouse.last || place, place, pickTools.radius, width / height);
  pickMouse.last = place;
  picking.hover = { thing: {}, outline: pickMouse.stroke, away: takesAway() };
  drawPicking();
}

function strokeDone() {
  const { stroke } = pickMouse;
  Object.assign(pickMouse, { stroke: null, last: null });
  picking.hover = null;
  if (!takesAway()) changePick(() => withPainted(picking, stroke));
  else if (picking.outlines.length) changePick(() => withoutOutline(stroke));
  else drawPicking();
}

const resizeBrush = (by) => {
  pickTools.radius = Math.max(BRUSH.least, Math.min(BRUSH.most, pickTools.radius * BRUSH.step ** by));
  showPickTools();
};

// ---------- The mouse ----------

// Alt can be pressed or let go of without the mouse moving.
function setAlt(alt) {
  if (pickMouse.alt === alt) return;
  pickMouse.alt = alt;
  forgetSize();
  showPickTools();
  lightUp();
}

pickView.canvas.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0 || picking.following || picking.busy || picking.frame === null) return;
  pickView.canvas.setPointerCapture(ev.pointerId);
  pickMouse.from = ev;
  setAlt(ev.altKey);
  if (pickTools.brush) paintTo(pickView.place(ev, true));
});
pickView.canvas.addEventListener('pointermove', (ev) => {
  const { from, sizedAt } = pickMouse;
  pickMouse.at = pickView.place(ev);
  if (!from) setAlt(ev.altKey); // a box or a stroke stays what it was started as
  if (sizedAt && isBox(sizedAt, ev)) forgetSize();
  showBrush(ev);
  if (!from) lightUp();
  else if (pickTools.brush) paintTo(pickView.place(ev, true));
  else showPickBox(isBox(from, ev) ? from : null, ev);
});
pickView.canvas.addEventListener('pointerup', (ev) => {
  const { from } = pickMouse;
  pickMouse.from = null;
  showPickBox(null);
  if (!from) return;
  if (pickTools.brush) strokeDone();
  else if (isBox(from, ev)) boxDrawn(pickView.place(from, true), pickView.place(ev, true));
  else clickAt(pickView.place(from, true));
});
function dropDrag() {
  Object.assign(pickMouse, { from: null, stroke: null, last: null });
  showPickBox(null);
}
pickView.canvas.addEventListener('pointercancel', dropDrag);
pickView.canvas.addEventListener('pointerleave', () => {
  pickMouse.at = null;
  showBrush(null);
  lightUp();
});
pickView.canvas.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  const by = Math.sign(ev.deltaY || ev.deltaX);
  if (!by || picking.following || pickMouse.from) return;
  if (pickTools.brush) {
    resizeBrush(-by);
    showBrush(ev);
    return;
  }
  Object.assign(pickMouse, { size: turnedSize(pickMouse.size, by), sizedAt: ev });
  lightUp();
});
// The viewer behind it zooms and pans with these.
for (const type of ['pointerdown', 'dblclick', 'wheel', 'contextmenu'])
  $('subject').addEventListener(type, (ev) => ev.stopPropagation());

// ---------- The keys ----------

const PICK_KEYS = {
  Escape: () => (picking.following ? stopFollowing() : closePicking()),
  Enter: () => followOrFinish(),
  b: () => setPickTools({ brush: !pickTools.brush }),
  '[': () => resizeBrush(-1),
  ']': () => resizeBrush(1),
};

window.addEventListener(
  'keydown',
  (e) => {
    if (!picking.on || e.target.closest('input:not([type=range]), textarea, select')) return;
    if (e.key === 'Alt') {
      e.preventDefault(); // it would go to the window's menu
      if (!pickMouse.from) setAlt(true);
      return;
    }
    const held = e.ctrlKey || e.metaKey;
    const undo = e.key.toLowerCase() === 'z' && held && !e.shiftKey;
    // On a button, Enter presses that.
    const act = undo ? undoPick : !held && !(e.key === 'Enter' && e.target.closest('button')) && PICK_KEYS[e.key];
    if (!act) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    act();
  },
  true,
);
window.addEventListener('keyup', (e) => {
  if (!picking.on || e.key !== 'Alt') return;
  e.preventDefault();
  if (!pickMouse.from) setAlt(false);
});
window.addEventListener('blur', () => setAlt(false));
