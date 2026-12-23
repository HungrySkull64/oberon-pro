'use strict';
// Making another version of the edit in another shape: a copy of the sequence whose clips
// fill the new frame and follow their subject. No page elements here
// (test/reframe.test.js); menu.js uses it.

// Does a clip need Reframe to fill a frame of this shape? Not one that has it, one that is
// about that shape already, or a small picture placed on top of others.
const SAME_SHAPE = 0.02;
function needsReframe(c, frame) {
  const v = !isMade(c) && c.track[0] === 'V' && c.m.info?.video;
  if (!v || findEffect(c, 'reframe')) return false;
  const placed = findEffect(c, 'transform');
  if (placed && largestScale({ effects: [placed] }) < 100) return false;
  return Math.abs(v.width / v.height / (frame.w / frame.h) - 1) > SAME_SHAPE;
}

// A text or shape made for the frame `from`, placed and sized for the frame `to`: as far
// from the middle for its size, and no wider than fits. Both are { w, h } in effect units.
function refitted(e, from, to) {
  const { x, y, w, size } = EFFECT_BY_TYPE.get(e.type).frame;
  const across = to.w / from.w;
  const down = to.h / from.h;
  const whole = e.type === 'shape' && e.params.w >= from.w && e.params.h >= from.h;
  if (whole) return scaledControls(e, { x: across, y: down, w: across, h: down });
  // Text wraps at its width, so it only gets smaller letters where a word would not fit.
  const most = to.w * 0.9;
  const k = Math.min(1, most / e.params[w]);
  const scales = { [x]: across, [y]: down, [w]: k };
  if (size) scales[size] = Math.max(k, Math.min(1, across * 1.35));
  else scales.h = k;
  return scaledControls(e, scales);
}

// The effect with controls, and their keyframes, multiplied.
function scaledControls(e, scales) {
  const params = { ...e.params };
  const keys = e.keys && { ...e.keys };
  for (const [key, k] of Object.entries(scales)) {
    const scaled = (v) => Math.round(v * k * 10) / 10;
    params[key] = scaled(params[key]);
    if (keys?.[key]) keys[key] = keys[key].map((one) => ({ ...one, v: scaled(one.v) }));
  }
  return { ...e, params, ...(keys && { keys }) };
}

// The same for a text or shape that is stuck to a subject (subject/stick.js), where `e` is
// refitted already: as far from the subject as it was, but no further to the side than fits.
// `fills`: the video that shows the subject fills the new frame with Reframe.
function stuckRefitted(e, was, { from, to, fills }) {
  const { stuckAt, reel } = was.params;
  const [w, h] = reelShelf.get(reel)?.shape || [];
  if (!stuckAt || !w) return e;
  const { x, y, w: wide } = EFFECT_BY_TYPE.get(e.type).frame;
  const fit = fittedPart({ w, h }, to).w;
  const shown = fills ? 1 / viewOf({ w, h }, to)[0] : fit;
  const larger = (shown * to.w) / (fittedPart({ w, h }, from).w * from.w);
  const aside = Math.max(0, (to.w - e.params[wide]) / 2);
  const across = Math.max(-aside, Math.min(aside, (was.params[x] - stuckAt.x) * larger));
  const place = {
    x: e.params[x] - across,
    y: e.params[y] - (was.params[y] - stuckAt.y) * larger,
    size: (stuckAt.size * shown) / fit,
  };
  return { ...e, params: { ...e.params, stuckAt: place } };
}

// The clips for another frame; both are project settings. Gives { clips, reframed }: those
// that got Reframe, whose subject is still to be found.
function clipsRefitted(clips, from, to) {
  const [old, now] = [from, to].map(unitFrame);
  const reframed = [];
  const isFilled = (c) => needsReframe(c, to) || !!findEffect(c, 'reframe');
  const madeRefitted = (e) => {
    if (!isLayerKind(e)) return e;
    const fills = clips.some((c) => c.followed?.includes(e.params.reel) && isFilled(c));
    return stuckRefitted(refitted(e, old, now), e, { from: old, to: now, fills });
  };
  const refit = (c) => {
    if (isMade(c)) return { ...c, effects: c.effects.map(madeRefitted) };
    if (!needsReframe(c, to)) return { ...c };
    const next = { ...c, effects: withEffect(c.effects, makeEffect('reframe')) };
    reframed.push(next);
    return next;
  };
  return { clips: clips.map(refit), reframed };
}
