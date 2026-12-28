'use strict';
// Picking a subject on the picture, for an effect with a `reel` control: what is picked in
// the frame on screen, and what changes it. pick-mouse.js is the mouse and the keys,
// pick-tools.js the buttons around the picture, and following.js follows what is picked.
// The sums are in picks.js.

const picking = {
  on: false,
  clip: null, // the one whose picture it is picked on
  owner: null, // the one with the effect it is for: the same clip, or one that goes along with it
  effect: null, // the id of that
  use: null, // what to say and do instead of what the catalog says for it (areas/wand.js)
  range: [0, 1], // the frames the clip shows
  frame: null, // the one on screen
  reel: null, // the outlines so far
  things: [], // what is picked in this frame, and
  outlines: [], // the outline of each
  before: [], // earlier picks, for Undo
  changed: false, // something was picked since it was last followed
  hover: null, // { thing, outline, away } under the mouse; see pick-mouse.js
  busy: '', // what it is doing, in words
  following: false,

  // Follows the playhead; called whenever that moves or the edit changes.
  show() {
    if (!this.on || this.following) return;
    const { owner } = this;
    const same = tl.clips.includes(this.clip) && tl.clips.includes(owner) && tl.selected.has(owner.id) && pickedFor();
    if (!same || prog.playing || view.mode !== 'timeline' || !isAt(this.clip, tl.playhead)) closePicking();
    else if (frameAtPlayhead() !== this.frame) loadPickFrame();
    else if (pickTools.cutOut) drawPicking(); // its settings may have changed
  },
};

// The effect a subject is being picked for, and what the catalog says about it.
const pickedFor = () => effectOf(picking.owner, picking.effect);
const pickedForDef = () => picking.use || EFFECT_BY_TYPE.get(pickedFor().type);

const canIsolate = (c) => ['video', 'image'].includes(c.m.kind) && !!c.m.info?.video;
const frameAtPlayhead = () =>
  isStill(picking.clip.m) ? 0 : Math.floor(srcTime(picking.clip, tl.playhead) * mediaFps(picking.clip.m) + 1e-6);

function clipFrames(c) {
  if (isStill(c.m)) return [0, 1];
  const [from, to] = mediaSpan(c, visibleFrom(c), visibleTo(c));
  return framesShown(from, to, mediaFps(c.m), mediaLength(c.m));
}

// The video for the model, and what its reel says about it.
function subjectVideo(m) {
  const { fpsNum, fpsDen, width, height } = m.info.video;
  const rate = isStill(m) ? [30, 1] : [fpsNum, fpsDen];
  return { file: m.path, rate, still: isStill(m), shape: [width, height] };
}

// Opens the picture of clip c to pick on, for the effect `id` of `owner`. `range`: the
// frames to follow it through.
function pickSubject(
  c,
  id,
  { owner = c, reel = effectOf(owner, id).params.reel, range = clipFrames(c), use = null } = {},
) {
  if (picking.on) closePicking();
  pauseWatching();
  activeMode().pause();
  setMode('timeline');
  showPanel('viewer');
  tl.selected = new Set(withLinked([owner]).map((x) => x.id));
  if (!isAt(c, tl.playhead)) programSeek(c.start);
  Object.assign(picking, { on: true, clip: c, owner, effect: id, range, use, frame: null, before: [] });
  picking.reel = reelShelf.get(reel) || null;
  Object.assign(picking, { things: [], outlines: [], changed: false, hover: null, following: false });
  pickView.open(c.m);
  $('subject').hidden = false;
  startPickTools();
  selectionChanged();
  ob.subject.open(subjectVideo(c.m)).catch(pickingFailed);
  loadPickFrame();
}

function closePicking() {
  if (!picking.on) return;
  Object.assign(picking, { on: false, following: false });
  $('subject').hidden = true;
  ob.subject.close();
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
  const { clip, outlines, hover } = picking;
  const time = pictureTime(clip, tl.playhead);
  const cut = pickTools.cutOut && { effect: pickedFor(), time };
  pickView.draw(outlineAround(outlines), hover, cut);
  showPickTools();
}

// ---------- Changing what is picked ----------

// Finds the outlines of `things` in the frame on screen, or gives null if that has
// changed by then.
async function findThings(things) {
  const { frame, clip } = picking;
  const outlines = await ob.subject.pick(frame, things);
  return picking.on && picking.frame === frame && picking.clip === clip ? outlines : null;
}

// Changes what is picked to the answer of find() -> { things, outlines }, or null for none.
async function changePick(find) {
  if (picking.busy) return;
  const { things, outlines, changed, reel, before } = picking;
  picking.busy = 'Finding it…';
  showPickTools();
  try {
    const found = await find();
    if (!found) return;
    before.push({ things, outlines, changed, reel });
    Object.assign(picking, { ...found, changed: true, hover: null });
  } catch (e) {
    pickingFailed(e);
  } finally {
    picking.busy = '';
    if (picking.on) drawPicking();
  }
}

// What is picked, and `thing` as well.
async function withThing(thing) {
  const found = await findThings([thing]);
  return found && { things: [...picking.things, thing], outlines: [...picking.outlines, found[0]] };
}

// What is picked without what the outline `gone` is around.
async function withoutOutline(gone) {
  const { things, outlines } = withoutPiece(picking, gone);
  const cut = things.filter((thing) => thing.loose);
  const tidied = cut.length ? await findThings(cut) : [];
  if (!tidied) return null;
  const now = (list) => list.map((v, i) => (things[i].loose ? tidied[cut.indexOf(things[i])] : v));
  const bases = now(outlines);
  return { things: things.map((t, i) => (t.loose ? { points: [], base: bases[i] } : t)), outlines: bases };
}

async function withoutThing(thing) {
  const gone = await findThings([thing]);
  return gone && withoutOutline(gone[0]);
}

function undoPick() {
  if (!picking.before.length || picking.busy) return;
  Object.assign(picking, picking.before.pop(), { hover: null });
  drawPicking();
}

function startOver() {
  if (picking.busy) return;
  const { things, outlines, changed, reel, before } = picking;
  before.push({ things, outlines, changed, reel });
  Object.assign(picking, { reel: null, things: [], outlines: [], changed: false, hover: null });
  drawPicking();
}
