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
// Where in its media clip c is at timeline time t, on past the media's ends.
const mediaTime = (c, t) => c.in + (t - c.start);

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
  return [...effects, e];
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

const STILL = { x: 0, y: 0, scale: 100, rotation: 0 };
// How a clip's picture sits in the frame at timeline time t: place, see-through and blend mode.
function clipPlacement(c, t) {
  const at = (type) => {
    const e = c && findEffect(c, type);
    return e && paramsAt(e, mediaTime(c, t));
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
// The most a clip is ever enlarged, in percent (export decodes it that sharp).
function largestScale(c) {
  const e = findEffect(c, 'transform');
  return e ? Math.max(e.params.scale, ...keysOf(e, 'scale').map((k) => k.v)) : 100;
}
// A clip's loudness at media time t as a multiplier (its waveform is drawn with it).
function clipGain(c, t) {
  const e = findEffect(c, 'volume');
  return e ? dbGain(paramsAt(e, t).level) : 1;
}
