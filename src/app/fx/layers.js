'use strict';
// Draws timeline layers: each clip's effects, then its place in the frame,
// then any transition it is in the middle of. composite() calls this for the
// preview and the export alike.

// The transitions clip c is inside at time t, for its picture:
// { type, dir, set, p (0..1), arriving, alone }. set: its settings (transition-settings.js).
// alone: no neighbour, so it fades from or to nothing.
function pictureTransitions(c, t) {
  const out = [];
  const add = (holder, arriving) => {
    if (!hasTransition(holder)) return;
    const { clip, side } = holder;
    const { from, to } = transitionSpan(holder);
    if (arriving ? t >= to : t <= from) return;
    out.push({
      type: kindOf(holder),
      dir: clip[`${side}Dir`] || 'left',
      set: clip[`${side}Set`],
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
    if (tr.type === 'dissolve' && !hasShader(tr)) a *= Math.max(0, Math.min(1, tr.arriving ? tr.p : 1 - tr.p));
  return a;
}

// Empty canvases to work on: `placed` holds a layer on its way through a
// transition, `pair` clips drawn as one, `stencil` what cuts them, `made` a text or
// shape, `cut` a picture cut to a shape and `reframed` the part of one that is shown. There is a set for each kind of canvas
// drawn on. For a file (renderCanvas) they are in ordinary memory: fetching a picture
// back from the graphics card for every frame made exports much slower.
const emptyScratch = (inMemory, deep) => ({
  ...{ inMemory, deep, placed: null, pair: null, stencil: null, made: null, cut: null, reframed: null },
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

// The part of clip c's picture that its Reframe effect shows at media time `time`, filling
// a picture of the size `out`.
function reframedPicture(c, picture, p, time, out) {
  const v = c.m?.info?.video;
  const media = v ? { w: v.width, h: v.height } : { w: picture.width, h: picture.height };
  const part = fittedPart(media, { w: picture.width, h: picture.height });
  const [wide, high] = [part.w * picture.width, part.h * picture.height];
  const [left, top] = [(picture.width - wide) / 2, (picture.height - high) / 2];
  const at = cameraAt(p, time, media, out);
  // The edge of the picture lies between two pixels: stay clear of what is beside it.
  const within = (from, size, start, whole) => {
    const long = Math.min(size, whole - 2);
    return [Math.max(start + 1, Math.min(start + whole - 1 - long, start + from)), long];
  };
  const [x, w] = within(at.x * wide, at.w * wide, left, wide);
  const [y, h] = within(at.y * high, at.h * high, top, high);
  const deep = scratch.deep || !!picture.deep; // as in cutToShape
  scratchCanvas('reframed', out.w, out.h, deep).drawImage(picture, x, y, w, h, 0, 0, out.w, out.h);
  return scratch.reframed;
}

// The shader step for effect e at media time `time`, or null if it has none to do. `shown`:
// see effectStep; `steady`: the values of the clip's Steady effect; for the rest see withEffects.
function shaderStep(e, time, { plain, showPicked, steady, shown }) {
  const def = EFFECT_BY_TYPE.get(e.type);
  if (!def.passes || (plain && !def.cuts)) return null;
  if (!def.steadies) return effectStep(e, time, { uShow: +(showPicked === e.id) }, shown);
  const moved = steady && steadyValues(steady, shown);
  return moved && effectStep(e, time, moved);
}

// A clip's picture with its effects. They run on the clip's own time, so moving
// effects carry on across a cut. What only the preview asks for (picture.js): `plain`,
// only cut it to its shapes, as the user turned effects off; `ungraded`, leave out its
// grade; `showPicked`, the id of a Picked Color that shows what it picks. `out`: the size
// { w, h } to make it, if other than the picture's own.
function withEffects(c, t, picture, { plain, ungraded, showPicked, out } = {}) {
  const time = pictureTime(c, t);
  const shown = shownTime(c, time);
  let steps = [];
  const steady = plain ? null : steadyOn(c, time);
  const run = () => {
    const px = picture.width / unitFrame(project).w;
    if (steps.length) picture = runFxSteps(picture, steps, px, time, scratch.deep);
    steps = [];
  };
  for (const e of drawingOrder(clipEffects(c, 'video'))) {
    if (ungraded && isGradeStep(e)) continue;
    const def = EFFECT_BY_TYPE.get(e.type);
    const step = shaderStep(e, time, { plain, showPicked, steady, shown });
    if (step) steps.push(step);
    const other = def.reframes || (def.cuts && !def.passes);
    if (!other) continue;
    run();
    if (def.reframes) {
      const size = out || { w: picture.width, h: picture.height };
      const p = paramsAt(e, time);
      picture = reframedPicture(c, picture, { ...p, track: steadiedTrack(p.track, steady) }, time, size);
    } else picture = cutToShape(picture, paramsAt(e, time));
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
  if (c) picture = withEffects(c, l.t, picture, { ...l, out: { w: width, h: height } });
  const moves = (l.transitions || []).filter(hasShader);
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
