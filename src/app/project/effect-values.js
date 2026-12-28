'use strict';
// Checks the values of the effects in a project file, which may come from someone else and
// hold anything. No page elements here (test/effect-values.test.js). A value its control
// could not have given becomes the control's starting value. Lists, places and tracks are
// checked by what reads them, and values of controls this app doesn't know are left as they
// are, for the newer app that wrote them.
const LONGEST = 1e7; // seconds: no moment in a project is later than this (115 days)
const isMoment = (t) => Number.isFinite(t) && Math.abs(t) <= LONGEST;

const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const isText = (v) => typeof v === 'string';
const SOFT_MOST = 1e6; // for sliders that take typed values beyond their ends

// Is v something control p can hold? Numbers beyond its ends are brought back to them after.
const FITS = {
  number: (v) => Number.isFinite(v),
  color: isColor,
  choice: (v, p) => p.options.some(([o]) => o === v),
  words: isText,
  font: isText,
  curve: isText,
  reel: isText,
  lut: isText,
  loops: isLoops,
  place: (v) => v === null || (!!v && [v.x, v.y, v.size].every(Number.isFinite)),
};

function fittingValue(p, v) {
  if (FITS[p.type] && !FITS[p.type](v, p)) return p.v;
  return p.type === 'number' ? Math.max(-SOFT_MOST, Math.min(SOFT_MOST, clampParam(p, v))) : v;
}

function fittingKeys(p, list) {
  return (Array.isArray(list) ? list : [])
    .filter((k) => k && isMoment(k.t))
    .map((k) => ({ ...k, v: fittingValue(p, k.v) }))
    .sort((a, b) => a.t - b.t);
}

// An effect of a type this app has, with only values it can work with.
function fittingEffect(e) {
  const params = { ...e.params };
  const keys = {};
  for (const p of EFFECT_BY_TYPE.get(e.type).params) {
    if (Object.hasOwn(params, p.key)) params[p.key] = fittingValue(p, params[p.key]);
    const list = fittingKeys(p, e.keys?.[p.key]);
    if (list.length) keys[p.key] = list;
  }
  const fitting = { ...e, params, keys };
  if (!Object.keys(keys).length) delete fitting.keys;
  return fitting;
}
