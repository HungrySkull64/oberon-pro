'use strict';
// Keyframes: any control of an effect can change over time. An effect keeps them
// in `keys`: { <control>: [{ t, v, ease }] }, sorted by t. Times are seconds in
// the clip's media, so keyframes stay on their picture when the clip is moved,
// trimmed or cut. `ease` is how the value travels to the next keyframe. As with
// all effect data, nothing here changes a list in place.

const KEY_NEAR = 0.004; // seconds: closer than this is the same moment (under half a frame at 120 fps)
const EASES = [
  ['linear', 'Steady', (x) => x],
  ['smooth', 'Smooth', (x) => x * x * (3 - 2 * x)],
  ['in', 'Speeds up', (x) => x * x * x],
  ['out', 'Slows down', (x) => 1 - Math.pow(1 - x, 3)],
  ['back', 'Overshoots', (x) => 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2)],
  [
    'bounce',
    'Bounces',
    (x) => {
      const n = 7.5625;
      if (x < 1 / 2.75) return n * x * x;
      if (x < 2 / 2.75) return n * (x - 1.5 / 2.75) ** 2 + 0.75;
      if (x < 2.5 / 2.75) return n * (x - 2.25 / 2.75) ** 2 + 0.9375;
      return n * (x - 2.625 / 2.75) ** 2 + 0.984375;
    },
  ],
  ['hold', 'Holds, then jumps', () => 0],
];
const EASE_BY_NAME = new Map(EASES.map((e) => [e[0], e[2]]));

const keysOf = (e, key) => (e.keys && e.keys[key]) || [];
const isKeyed = (e, key) => keysOf(e, key).length > 0;
const keyAt = (e, key, t) => keysOf(e, key).find((k) => Math.abs(k.t - t) < KEY_NEAR);

function mixColors(a, b, x) {
  const part = (h, i) => parseInt(h.slice(i, i + 2), 16);
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.max(0, Math.min(255, Math.round(part(a, i) + (part(b, i) - part(a, i)) * x)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

// Control p's value at media time t; without a time, its resting value.
function valueAt(e, p, t) {
  const keys = keysOf(e, p.key);
  if (!keys.length || t === undefined) return e.params[p.key] ?? p.v;
  const i = keys.findIndex((k) => k.t > t);
  if (i === 0) return keys[0].v;
  if (i < 0) return keys[keys.length - 1].v;
  const a = keys[i - 1];
  const b = keys[i];
  if (!['number', 'color', 'curve', 'loops'].includes(p.type)) return a.v;
  const x = (EASE_BY_NAME.get(a.ease) || EASE_BY_NAME.get('linear'))((t - a.t) / (b.t - a.t));
  if (p.type === 'color') return mixColors(a.v, b.v, x);
  if (p.type === 'curve') return mixCurves(a.v, b.v, x, p.ring);
  if (p.type === 'loops') return mixAreas(a.v, b.v, x);
  if (!p.log) return clampParam(p, a.v + (b.v - a.v) * x);
  const from = alongOf(p, a.v);
  return clampParam(p, valueAlong(p, from + (alongOf(p, b.v) - from) * x));
}

// All of an effect's values at media time t.
function paramsAt(e, t) {
  if (!e.keys) return e.params;
  const out = { ...e.params };
  for (const key of Object.keys(e.keys)) out[key] = valueAt(e, effectParam(e.type, key), t);
  return out;
}

// A new effect for clip c. Some come with keyframes, set from timeline time t on.
function newEffect(type, c, t) {
  const e = makeEffect(type);
  const { added } = EFFECT_BY_TYPE.get(type);
  if (!added) return e;
  const from = t >= c.start && t < clipEnd(c) ? mediaTime(c, t) : firstOf(c);
  const keys = (list) => {
    const moves = list.map(([after, v]) => ({ t: from + wayOf(c) * after, v, ease: 'linear' }));
    return c.back ? moves.reverse() : moves;
  };
  return { ...e, keys: Object.fromEntries(Object.entries(added).map(([key, list]) => [key, keys(list)])) };
}

// ---------- Changing keyframes ----------

// Replaces one control's keyframes. With none left, the control rests at `rest`.
function withKeys(effects, id, key, list, rest) {
  return effects.map((e) => {
    if (e.id !== id) return e;
    const keys = { ...e.keys, [key]: [...list].sort((a, b) => a.t - b.t) };
    if (list.length) return { ...e, keys };
    delete keys[key];
    const next = { ...e, keys, params: rest === undefined ? e.params : { ...e.params, [key]: rest } };
    if (!Object.keys(keys).length) delete next.keys;
    return next;
  });
}

// Sets a keyframe at t, keeping how an existing one eases.
function withKey(effects, id, key, t, v) {
  const e = effects.find((x) => x.id === id);
  const old = keyAt(e, key, t);
  return withKeys(effects, id, key, [
    ...keysOf(e, key).filter((k) => k !== old),
    { ease: 'linear', ...old, t: old ? old.t : t, v },
  ]);
}

// Changes the keyframes of all these controls that are at t. Without `change`, they go.
function withKeysAt(effects, id, params, t, change) {
  const e = effects.find((x) => x.id === id);
  return params.reduce((list, p) => {
    const at = (k) => Math.abs(k.t - t) < KEY_NEAR;
    const keys = keysOf(e, p.key);
    const next = change ? keys.map((k) => (at(k) ? change(k) : k)) : keys.filter((k) => !at(k));
    return withKeys(list, id, p.key, next, valueAt(e, p, t));
  }, effects);
}

// Changes a control as the user sees it at time t: a keyframed control gets a
// keyframe there, any other just takes the value.
function withValue(effects, id, key, v, t) {
  if (
    isKeyed(
      effects.find((e) => e.id === id),
      key,
    )
  )
    return withKey(effects, id, key, t, v);
  return withParam(effects, id, key, v);
}

// The same moves, last to first, within the time they already cover.
function reversedKeys(keys) {
  const sum = keys[0].t + keys[keys.length - 1].t;
  return keys.map((k, i) => ({ t: sum - k.t, v: k.v, ease: i ? keys[i - 1].ease : 'linear' })).reverse();
}
