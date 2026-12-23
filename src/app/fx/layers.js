'use strict';
// Draws timeline layers: each clip's effects, then its place in the frame,
// then any transition it is in the middle of. composite() calls this for the
// preview and the export alike.

// The transitions clip c is inside at time t, for its picture:
// { type, dir, p (0..1), arriving, alone }. alone: no neighbour, so it fades from or to nothing.
function pictureTransitions(c, t) {
  const out = [];
  const add = (holder, arriving) => {
    if (!hasTransition(holder)) return;
    const { clip, side } = holder;
    const { from, to } = transitionSpan(holder);
    if (arriving ? t >= to : t <= from) return;
    out.push({
      type: clip[`${side}Kind`] || 'dissolve',
      dir: clip[`${side}Dir`] || 'left',
      p: transitionProgress(holder, t),
      arriving,
      alone: !joinsClips(holder),
    });
  };
  add({ clip: c, side: 'tin' }, true);
  add(transitionHolder(c, 'tout'), false);
  return out;
}

// How see-through the dissolves among them make the layer.
function dissolveAlpha(transitions) {
  let a = 1;
  for (const tr of transitions)
    if (tr.type === 'dissolve') a *= Math.max(0, Math.min(1, tr.arriving ? tr.p : 1 - tr.p));
  return a;
}

// Empty canvases to work on: `placed` holds a layer on its way through a
// transition, `pair` clips drawn as one, `stencil` what cuts them, `made` a text or
// shape and `cut` a picture cut to a shape. There is a set for each kind of canvas
// drawn on. For a file (renderCanvas) they are in ordinary memory: fetching a picture
// back from the graphics card for every frame made exports much slower.
const emptyScratch = (inMemory, deep) => ({
  ...{ inMemory, deep, placed: null, pair: null, stencil: null, made: null, cut: null },
});
const scratchSets = new Map();
let scratch = emptyScratch(false, false); // the set in use: stackLayers picks it
function scratchFor(g) {
  const { willReadFrequently: inMemory, colorType } = g.getContextAttributes();
  const kind = `${inMemory} ${colorType}`;
  if (!scratchSets.has(kind)) scratchSets.set(kind, emptyScratch(inMemory, colorType === 'float16'));
  return scratchSets.get(kind);
}
function scratchCanvas(name, width, height, deep = scratch.deep) {
  if (scratch[name]?.deep !== deep) scratch[name] = document.createElement('canvas');
  const c = scratch[name];
  if (c.width !== width || c.height !== height) {
    c.width = width;
    c.height = height;
  }
  const g = context2d(c, deep, { willReadFrequently: scratch.inMemory });
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, width, height);
  return g;
}

function drawPlaced(g, picture, at, width, height) {
  const k = width / unitFrame(project).w; // effect units to output pixels
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.translate(width / 2 + at.x * k, height / 2 + at.y * k);
  g.rotate((at.rotation * Math.PI) / 180);
  g.scale(at.scale / 100, at.scale / 100);
  // A layer may hold more detail than the output (export does this for
  // enlarged clips), so it is always drawn at the output's size.
  g.drawImage(picture, -width / 2, -height / 2, width, height);
  g.setTransform(1, 0, 0, 1, 0, 0);
}

// Draws layers, bottom first. Clips changing over into one another are added
// together by themselves first and then drawn as one picture, so the change is
// even all over, also where one of them doesn't fill the frame. What text and
// shapes above cut is drawn by itself first too.
function stackLayers(layers, g, width, height) {
  scratch = scratchFor(g);
  for (const { layers: together, cutters } of stacksOf(layers)) {
    const { blend } = clipPlacement(together[0].clip, together[0].t);
    if (together.length === 1 && !cutters.length) {
      drawLayer(together[0], g, width, height, blend);
      continue;
    }
    const pair = scratchCanvas('pair', width, height);
    for (const l of together) drawLayer(l, pair, width, height, 'lighter');
    for (const cutter of cutters) cutWith(cutter, pair, width, height);
    g.globalCompositeOperation = blend;
    g.drawImage(scratch.pair, 0, 0);
    g.globalCompositeOperation = 'source-over';
  }
}

// Cuts the picture on `g` to text or shapes, or takes them out of it, and then
// draws their outlines around the cut.
function cutWith({ use, layers }, g, width, height) {
  const stencil = scratchCanvas('stencil', width, height);
  for (const l of layers) drawLayer(l, stencil, width, height, 'lighter', 'stencil');
  g.globalCompositeOperation = use === 'keep' ? 'destination-in' : 'destination-out';
  g.drawImage(scratch.stencil, 0, 0);
  g.globalCompositeOperation = 'source-over';
  const outlined = layers.filter((l) => paramsAt(madeEffect(l.clip), mediaTime(l.clip, l.t)).line > 0);
  for (const l of outlined) drawLayer(l, g, width, height, 'source-over', 'line');
}

// A text or shape layer as a picture. `part`: see shapes/paint.js.
function madePicture(c, t, width, height, part) {
  const e = madeEffect(c);
  const time = mediaTime(c, t);
  let p = paramsAt(e, time);
  if (byWord(p)) p = { ...p, now: wordNow(c, wordsIn(p.words), time) };
  paintMade(scratchCanvas('made', width, height), e.type, p, part, undefined, carryOf(c, t));
  return scratch.made;
}

// The picture cut to the shape of a 'cutout' effect.
function cutToShape(picture, p) {
  // Two cuts in a row work on the same canvas.
  if (picture !== scratch.cut) {
    // What effects make of it next is as smooth as the picture was.
    const deep = scratch.deep || !!picture.deep;
    scratchCanvas('cut', picture.width, picture.height, deep).drawImage(picture, 0, 0);
  }
  const g = scratch.cut.getContext('2d');
  paintMade(g, 'shape', p, 'stencil', p.keep === 'in' ? 'destination-in' : 'destination-out');
  paintMade(g, 'shape', p, 'line');
  return scratch.cut;
}

// A clip's picture with its effects. They run on the clip's own time, so moving
// effects carry on across a cut. What only the preview asks for (picture.js): `plain`,
// only cut it to its shapes, as the user turned effects off; `ungraded`, leave out its
// grade; `showPicked`, the id of a Picked Color that shows what it picks.
function withEffects(c, t, picture, { plain, ungraded, showPicked } = {}) {
  const time = pictureTime(c, t);
  let steps = [];
  const run = () => {
    const px = picture.width / unitFrame(project).w;
    if (steps.length) picture = runFxSteps(picture, steps, px, time, scratch.deep);
    steps = [];
  };
  for (const e of clipEffects(c, 'video')) {
    if (ungraded && isGradeStep(e)) continue;
    const def = EFFECT_BY_TYPE.get(e.type);
    if (def.passes && (!plain || def.cuts)) steps.push(effectStep(e, time, { uShow: +(showPicked === e.id) }));
    if (!def.cuts || def.passes) continue;
    run();
    picture = cutToShape(picture, paramsAt(e, time));
  }
  run();
  return picture;
}

function drawLayer(l, g, width, height, blend, part = 'all') {
  const c = l.clip;
  const at = clipPlacement(c, l.t);
  const alpha = Math.max(0, Math.min(1, l.alpha * at.opacity));
  if (alpha <= 0) return;
  let picture = isMade(c) ? madePicture(c, l.t, width, height, part) : l.canvas;
  if (c) picture = withEffects(c, l.t, picture, l);
  const moves = (l.transitions || []).filter((tr) => TRANSITION_BY_TYPE.get(tr.type)?.pass);
  g.globalAlpha = alpha;
  g.globalCompositeOperation = blend;
  if (moves.length) {
    drawPlaced(scratchCanvas('placed', width, height), picture, at, width, height);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(
      runFxSteps(scratch.placed, moves.map(transitionStep), width / unitFrame(project).w, l.t, scratch.deep),
      0,
      0,
      width,
      height,
    );
  } else drawPlaced(g, picture, at, width, height);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}
