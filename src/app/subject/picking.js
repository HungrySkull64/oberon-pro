'use strict';
// Picking the subject to isolate, on the picture: point at something to see what would be
// picked, click to pick it, drag a box around it, or Alt+click to take something away.
// What is picked is followed by following.js. The sums are in picks.js.

const DRAG_LEAST = 5; // pixels before a click is a box

const picking = {
  on: false,
  clip: null,
  effect: null, // its id
  range: [0, 1], // the frames the clip shows
  frame: null, // the one on screen
  reel: null, // the outlines so far
  things: [], // what is picked in this frame, and
  outlines: [], // the outline of each
  before: [], // earlier picks, for Undo
  changed: false, // something was picked since it was last followed
  hover: null, // { thing, outline } under the mouse
  busy: '', // what it is doing, in words
  following: false,

  // Follows the playhead; called whenever that moves or the edit changes.
  show() {
    if (!this.on || this.following) return;
    const same = tl.clips.includes(this.clip) && effectOf(this.clip, this.effect) && tl.selected.has(this.clip.id);
    if (!same || prog.playing || view.mode !== 'timeline' || !isAt(this.clip, tl.playhead)) closePicking();
    else if (frameAtPlayhead() !== this.frame) loadPickFrame();
  },
};

const canIsolate = (c) => ['video', 'image'].includes(c.m.kind) && !!c.m.info?.video;
const frameAtPlayhead = () =>
  isStill(picking.clip.m) ? 0 : Math.floor(srcTime(picking.clip, tl.playhead) * mediaFps(picking.clip.m) + 1e-6);

function clipFrames(c) {
  if (isStill(c.m)) return [0, 1];
  const [from, to] = [visibleFrom(c), visibleTo(c)].map((t) => mediaTime(c, t));
  return framesShown(from, to, mediaFps(c.m), mediaLength(c.m));
}

// The video for the model, and what its reel says about it.
function subjectVideo(m) {
  const { fpsNum, fpsDen, width, height } = m.info.video;
  const rate = isStill(m) ? [30, 1] : [fpsNum, fpsDen];
  return { file: m.path, rate, still: isStill(m), shape: [width, height] };
}

const isolateSubject = () => addFx({ kind: 'video', type: 'isolate' });

// Opens the picture of clip c to pick on, for its effect `id`.
async function pickSubject(c, id) {
  if (picking.on) closePicking();
  activeMode().pause();
  setMode('timeline');
  tl.selected = new Set(withLinked([c]).map((x) => x.id));
  if (!isAt(c, tl.playhead)) programSeek(c.start);
  const reel = reelShelf.get(effectOf(c, id).params.reel) || null;
  Object.assign(picking, { on: true, clip: c, effect: id, reel, range: clipFrames(c), frame: null, before: [] });
  Object.assign(picking, { things: [], outlines: [], changed: false, hover: null, following: false });
  pickView.open(c.m);
  $('subject').hidden = false;
  selectionChanged();
  wc.subject.open(subjectVideo(c.m)).catch(pickingFailed);
  loadPickFrame();
}

function closePicking() {
  if (!picking.on) return;
  Object.assign(picking, { on: false, following: false, player: null });
  $('subject').hidden = true;
  wc.subject.close();
  renderEffects();
  redrawProgram();
}

function pickingFailed(e) {
  if (!picking.on) return; // closing it stops what it was doing
  closePicking();
  setStatusHint(`The subject could not be found: ${errorText(e)}`);
}

// ---------- The frame on screen ----------

const loadPickFrame = newestWins(async () => {
  if (!picking.on) return;
  const frame = frameAtPlayhead();
  if (frame === picking.frame) return;
  const { reel } = picking;
  const base = reel && frame >= reel.first && frame < reelEnd(reel) && outlineOf(reel, frame);
  Object.assign(picking, { frame, before: [], changed: false, hover: null });
  Object.assign(picking, base ? { things: [{ points: [], base }], outlines: [base] } : { things: [], outlines: [] });
  try {
    await pickView.load(frame);
  } catch (e) {
    pickingFailed(e);
  }
  if (picking.on && picking.frame === frame) drawPicking();
});

function drawPicking() {
  pickView.draw(outlineAround(picking.outlines), picking.hover?.outline);
  showPickBar();
}

// ---------- Picking ----------

// Finds the outlines of `things` in the frame on screen, or gives null if that has
// changed by then.
async function findThings(things) {
  const { frame, clip } = picking;
  const outlines = await wc.subject.pick(frame, things);
  return picking.on && picking.frame === frame && picking.clip === clip ? outlines : null;
}

// The outlines of `things`, of which only those that are new have to be found.
async function outlinesOf(things) {
  const { things: old, outlines } = picking;
  const isNew = (thing) => !old.includes(thing);
  const found = await findThings(things.filter(isNew));
  return found && things.map((thing) => (isNew(thing) ? found.shift() : outlines[old.indexOf(thing)]));
}

async function withThing(thing) {
  const things = [...picking.things, thing];
  const outlines = await outlinesOf(things);
  return outlines && { things, outlines };
}

// Without what is at a place. The model is asked first. Where it keeps the place all the
// same, what a click there would pick is taken out.
async function withoutThingAt(place) {
  const things = withoutPlace(picking.things, picking.outlines, place);
  const outlines = await outlinesOf(things);
  if (!outlines?.some((o) => isInside(o, place))) return outlines && { things, outlines };
  const gone = await findThings([thingAt(place)]);
  if (!gone) return null;
  const left = outlines.map((o) => (isInside(o, place) ? outlineWithout(o, gone[0]) : o));
  const kept = things.map((thing, i) => (left[i] === outlines[i] ? thing : { points: [], base: left[i] }));
  return { things: kept.filter((_, i) => left[i]), outlines: left.filter(Boolean) };
}

// Changes what is picked to the answer of find() -> { things, outlines }.
async function changePick(find) {
  const { things, outlines, changed, before } = picking;
  picking.busy = 'Finding it…';
  showPickBar();
  try {
    const found = await find();
    if (!found) return;
    before.push({ things, outlines, changed });
    Object.assign(picking, { ...found, changed: true, hover: null });
  } catch (e) {
    pickingFailed(e);
  } finally {
    picking.busy = '';
    if (picking.on) drawPicking();
  }
}

function pickAt(place, takeAway) {
  if (picking.busy) return;
  const there = picking.outlines.some((o) => isInside(o, place));
  if (takeAway && there) changePick(() => withoutThingAt(place));
  if (!takeAway && !there) changePick(() => withThing(hoverFits(picking.hover, place) || thingAt(place)));
}

// Is what lit up still what is under the mouse?
const hoverFits = (hover, place) => (hover && isInside(hover.outline, place) ? hover.thing : null);

function undoPick() {
  if (!picking.before.length || picking.busy) return;
  Object.assign(picking, picking.before.pop());
  drawPicking();
}

// ---------- The mouse ----------

const pickMouse = { from: null, at: null, alt: false };

const canLightUp = () => picking.on && !picking.following && !picking.busy && !pickMouse.from && picking.frame !== null;

// What a click would add where the mouse is, or null where it would add nothing.
function thingUnderMouse() {
  const { at, alt } = pickMouse;
  if (!at || alt || picking.outlines.some((o) => isInside(o, at))) return null;
  return hoverFits(picking.hover, at) || thingAt(at);
}

// Lights up what a click would pick.
const lightUp = newestWins(async () => {
  if (!canLightUp()) return;
  const thing = thingUnderMouse();
  if (thing === (picking.hover?.thing ?? null)) return;
  try {
    const found = thing && (await findThings([thing]));
    if (!canLightUp() || (thing && !found)) return;
    picking.hover = found && { thing, outline: found[0] };
    drawPicking();
  } catch (e) {
    pickingFailed(e);
  }
});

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

const isBox = (from, to) => Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY) >= DRAG_LEAST;

pickView.canvas.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0 || picking.following) return;
  pickView.canvas.setPointerCapture(ev.pointerId);
  pickMouse.from = ev;
});
pickView.canvas.addEventListener('pointermove', (ev) => {
  const { from } = pickMouse;
  Object.assign(pickMouse, { at: pickView.place(ev), alt: ev.altKey });
  if (from) showPickBox(isBox(from, ev) ? from : null, ev);
  else lightUp();
});
pickView.canvas.addEventListener('pointerup', (ev) => {
  const { from } = pickMouse;
  pickMouse.from = null;
  showPickBox(null);
  if (!from) return;
  const [a, b] = [pickView.place(from, true), pickView.place(ev, true)];
  if (!isBox(from, ev)) pickAt(a, ev.altKey);
  else if (!picking.busy) changePick(() => withThing(thingInBox(a, b)));
});
pickView.canvas.addEventListener('pointercancel', () => {
  pickMouse.from = null;
  showPickBox(null);
});
pickView.canvas.addEventListener('pointerleave', () => {
  pickMouse.at = null;
  lightUp();
});
// The viewer behind it zooms and pans with these.
for (const type of ['pointerdown', 'dblclick', 'wheel', 'contextmenu'])
  $('subject').addEventListener(type, (ev) => ev.stopPropagation());

window.addEventListener(
  'keydown',
  (e) => {
    if (!picking.on || e.target.closest('input, textarea, select')) return;
    const undo = e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey;
    if (e.key !== 'Escape' && !undo) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (undo) undoPick();
    else if (picking.following) wc.subject.stop();
    else closePicking();
  },
  true,
);
