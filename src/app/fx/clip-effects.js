'use strict';
// A clip's own effects. A clip starts with none: `clip.effects` is a list of
// { id, type, on, params, keys }, applied top to bottom (keys: see keys.js). The
// list and its entries are always replaced, never changed in place, so a plain
// copy of a clip is safe.

let nextEffectId = 1;
function makeEffect(type, params = {}) {
  const def = EFFECT_BY_TYPE.get(type);
  return {
    id: nextEffectId++,
    type,
    on: true,
    params: { ...Object.fromEntries(def.params.map((p) => [p.key, p.v])), ...params },
  };
}

const clipEffects = (c, kind) => (c.effects || []).filter((e) => e.on && EFFECT_BY_TYPE.get(e.type)?.kind === kind);
const findEffect = (c, type) => (c.effects || []).find((e) => e.on && e.type === type);

// Keeps a value inside what its control allows.
function clampParam(p, v) {
  if (p.type !== 'number') return v;
  if (p.whole) v = Math.round(v);
  if (p.soft) return p.floor === undefined ? v : Math.max(p.floor, v);
  return Math.max(p.min, Math.min(p.max, v));
}

function withEffect(effects, e) {
  const def = EFFECT_BY_TYPE.get(e.type);
  if (def.single && effects.some((x) => x.type === e.type)) return effects;
  return def.early ? [e, ...effects] : [...effects, e];
}
const withoutEffect = (effects, id) => effects.filter((e) => e.id !== id);
const withParam = (effects, id, key, v) =>
  effects.map((e) => (e.id === id ? { ...e, params: { ...e.params, [key]: v } } : e));

// Moves effect `id` so it sits just before `beforeId` (or last).
function reordered(effects, id, beforeId) {
  if (id === beforeId) return effects;
  const e = effects.find((x) => x.id === id);
  const rest = effects.filter((x) => x.id !== id);
  const i = rest.findIndex((x) => x.id === beforeId);
  rest.splice(i < 0 ? rest.length : i, 0, e);
  return rest;
}

// The order to draw them in. What goes by an outline of a subject is about the picture as it
// was shot, so it comes before Steady and Reframe, and the rest is about what is in the frame.
function drawingOrder(effects) {
  const has = (e, test) => test(EFFECT_BY_TYPE.get(e.type));
  const moving = [(def) => def.steadies, (def) => def.reframes].flatMap(
    (test) => effects.find((e) => has(e, test)) || [],
  );
  if (!moving.length) return effects;
  const rest = effects.filter((e) => !moving.includes(e));
  const outlined = rest.findLastIndex((e) => has(e, (def) => def.params.some((p) => p.type === 'reel')));
  return [...rest.slice(0, outlined + 1), ...moving, ...rest.slice(outlined + 1)];
}

const STILL = { x: 0, y: 0, scale: 100, rotation: 0 };
// How a clip's picture sits in the frame at timeline time t: place, see-through and blend mode.
function clipPlacement(c, t) {
  const at = (type) => {
    const e = c && findEffect(c, type);
    return e && paramsAt(e, pictureTime(c, t));
  };
  const opacity = at('opacity');
  const blend = at('blend');
  return {
    ...STILL,
    ...at('transform'),
    opacity: opacity ? opacity.amount / 100 : 1,
    blend: blend ? blend.mode : 'source-over',
  };
}
// The most a clip is ever enlarged, in percent (it is decoded that sharp).
function largestScale(c) {
  const most = (type, key) => {
    const e = findEffect(c, type);
    return e ? Math.max(e.params[key], ...keysOf(e, key).map((k) => k.v)) : 100;
  };
  const v = c.m?.info?.video;
  const filled = v && findEffect(c, 'reframe') ? fillingSize({ w: v.width, h: v.height }, project) : 100;
  return (most('transform', 'scale') * most('reframe', 'size') * filled) / 1e4;
}
// Touch up can add a second one, at the end.
const volumesOf = (c) => (c.effects || []).filter((e) => e.on && e.type === 'volume');
// A clip's loudness at media time t as a multiplier (its waveform is drawn with it).
function clipGain(c, t) {
  return volumesOf(c).reduce((gain, e) => gain * dbGain(paramsAt(e, t).level), 1);
}
