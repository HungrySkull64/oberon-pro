'use strict';
// The magic wand: click something on the picture and a drawn area wraps itself around it,
// to change like any other. It is picked as for Isolate (subject/picking.js), in the one
// frame on screen, and its outline is traced (trace.js).

const AT_THE_EDGE = 0.005; // an outline ends this near the edge of a picture that goes on

// Where a place on clip c's video, 0 to 1 each way, is on the picture its effect e gets, in
// percent: effects before it may move that picture (drawingOrder in fx/clip-effects.js).
function videoToPicture(c, e) {
  const time = pictureTime(c, tl.playhead);
  const order = drawingOrder(clipEffects(c, 'video'));
  const before = order.slice(0, order.indexOf(e));
  const has = (what) => before.find((x) => EFFECT_BY_TYPE.get(x.type)[what]);
  const { width, height } = c.m.info.video;
  const [media, frame] = [{ w: width, h: height }, unitFrame(project)];
  const steady = has('steadies') ? steadyOn(c, time) : null;
  const steadied = steady && steadyAt(steady, shownTime(c, time));
  const part = fittedPart(media, frame);
  let show = ([x, y]) => [0.5 + (x - 0.5) * part.w, 0.5 + (y - 0.5) * part.h];
  const reframe = has('reframes');
  if (reframe) {
    const p = paramsAt(reframe, time);
    const seen = cameraAt({ ...p, track: steadiedTrack(p.track, steady) }, time, media, frame);
    show = ([x, y]) => [(x - seen.x) / seen.w, (y - seen.y) / seen.h];
  }
  const toEdge = (v) => (v < AT_THE_EDGE ? 0 : v > 1 - AT_THE_EDGE ? 1 : v);
  return (place) => show(steadiedPlace(steadied, place.map(toEdge))).map((v) => v * 100);
}

// Puts an area around what is picked in place of the one there was.
function wrapAround({ owner: c, effect, outlines }) {
  const place = videoToPicture(c, effectOf(c, effect));
  const { w, h } = unitFrame(project);
  const loops = loopsAround(outlineAround(outlines), ([x, y]) => place([x / 100, y / 100]), w / h);
  closePicking();
  if (!loops.length) {
    setStatusHint('That is too small to draw around');
    return;
  }
  commit();
  c.effects = withValue(c.effects, effect, 'areaPath', writeLoops(loops), adjustTime(c));
  lookChanged();
  setStatusHint('Drag the points to change it · Click the line for another · Double-click one to make it round');
}

const WAND = { picksWhat: 'to draw around', follow: wrapAround };

function openWand(c, id) {
  areaDraw.close();
  adjust.focus = id;
  comeToClip(c);
  pickSubject(c, id, { reel: null, range: [0, 1], use: WAND });
}
