'use strict';
// Draws timeline layers: each clip's effects, then its place in the frame,
// then any transition it is in the middle of. composite() calls this for the
// preview and the export alike.

// The transitions clip c is inside at time t, for its picture:
// { type, dir, p (0..1), arriving, alone }. alone: no neighbour, so it fades from or to nothing.
function pictureTransitions(c, t) {
  const out = [];
  if (c.tin > 0) {
    const alone = !prevAdjacent(c);
    const p = (t - (c.start - (alone ? 0 : c.tin / 2))) / c.tin;
    if (p < 1) out.push({ type: c.tinKind || 'dissolve', dir: c.tinDir || 'left', p, arriving: true, alone });
  }
  const n = nextAdjacent(c);
  if (n && n.tin > 0) {
    const p = (t - (clipEnd(c) - n.tin / 2)) / n.tin;
    if (p > 0) out.push({ type: n.tinKind || 'dissolve', dir: n.tinDir || 'left', p, arriving: false, alone: false });
  } else if (c.tout > 0) {
    const p = (t - (clipEnd(c) - c.tout)) / c.tout;
    if (p > 0) out.push({ type: c.toutKind || 'dissolve', dir: c.toutDir || 'left', p, arriving: false, alone: true });
  }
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
// transition, `pair` holds clips that are changing over into one another.
const scratch = { placed: null, pair: null };
function scratchCanvas(name, width, height) {
  const c = (scratch[name] ||= document.createElement('canvas'));
  if (c.width !== width || c.height !== height) {
    c.width = width;
    c.height = height;
  }
  const g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, width, height);
  return g;
}

function drawPlaced(g, picture, at, width, height) {
  const k = width / project.w; // project pixels to output pixels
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
// even all over, also where one of them doesn't fill the frame.
function stackLayers(layers, g, width, height) {
  const joined = (a, b) =>
    b &&
    a.clip?.track === b.clip?.track &&
    (a.transitions || []).some((tr) => !tr.alone && !tr.arriving) &&
    (b.transitions || []).some((tr) => !tr.alone && tr.arriving);
  for (let i = 0; i < layers.length; i++) {
    if (!joined(layers[i], layers[i + 1])) {
      drawLayer(layers[i], g, width, height, clipPlacement(layers[i].clip, layers[i].t).blend);
      continue;
    }
    const pair = scratchCanvas('pair', width, height);
    const blend = clipPlacement(layers[i].clip, layers[i].t).blend;
    drawLayer(layers[i], pair, width, height, 'lighter');
    while (joined(layers[i], layers[i + 1])) drawLayer(layers[++i], pair, width, height, 'lighter');
    g.globalCompositeOperation = blend;
    g.drawImage(scratch.pair, 0, 0);
    g.globalCompositeOperation = 'source-over';
  }
}

function drawLayer(l, g, width, height, blend) {
  const c = l.clip;
  const at = clipPlacement(c, l.t);
  const alpha = Math.max(0, Math.min(1, l.alpha * at.opacity));
  if (alpha <= 0) return;
  let picture = l.canvas;
  const effects = c ? clipEffects(c, 'video').filter((e) => EFFECT_BY_TYPE.get(e.type).passes) : [];
  // Effects run on the clip's own time, so moving effects carry on across a cut.
  if (effects.length) {
    const t = mediaTime(c, l.t);
    picture = runFxSteps(
      picture,
      effects.map((e) => effectStep(e, t)),
      picture.width / project.w,
      t,
    );
  }
  const moves = (l.transitions || []).filter((tr) => TRANSITION_BY_TYPE.get(tr.type)?.pass);
  g.globalAlpha = alpha;
  g.globalCompositeOperation = blend;
  if (moves.length) {
    drawPlaced(scratchCanvas('placed', width, height), picture, at, width, height);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(runFxSteps(scratch.placed, moves.map(transitionStep), width / project.w, l.t), 0, 0, width, height);
  } else drawPlaced(g, picture, at, width, height);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}
