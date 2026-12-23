'use strict';
// The settings of a transition's style. They are kept on the clip as `tinSet` or
// `toutSet`: { control: value }; what isn't there has its starting value. A changed set is always
// a new object, as undo keeps the old one. No page elements here.

const kindOf = ({ clip, side }) => clip[`${side}Kind`] || 'dissolve';

// A setting as it counts: a project file can hold anything.
function settingOf(p, set) {
  const v = set?.[p.key];
  if (p.type === 'number') return Number.isFinite(v) ? Math.max(p.min, Math.min(p.max, v)) : p.v;
  if (p.type === 'color') return /^#[0-9a-f]{6}$/i.test(v) ? v : p.v;
  return p.options.some(([o]) => o === v) ? v : p.v;
}
const settingsOf = (def, set) => Object.fromEntries((def.params || []).map((p) => [p.key, settingOf(p, set)]));

// Does this one need its shader? Otherwise the layer is only made see-through.
function hasShader({ type, set }) {
  const def = TRANSITION_BY_TYPE.get(type);
  return !!def?.pass && !def.plain?.(settingsOf(def, set));
}

// Gives a transition another style, with the settings that style starts with.
function setKind({ clip, side }, type) {
  if (kindOf({ clip, side }) !== type) delete clip[`${side}Set`];
  clip[`${side}Kind`] = type;
}

function changeSetting({ clip, side }, key, v) {
  clip[`${side}Set`] = { ...clip[`${side}Set`], [key]: v };
}

// ---------- Looks ----------

// Looks (looks.js) are about effects. This is a transition as one of those: its type
// begins with 'transition/', so the names people save don't get mixed up with effects'.
const TRANSITION_LOOK = 'transition/';
function asEffect(holder) {
  const def = TRANSITION_BY_TYPE.get(kindOf(holder));
  return { type: TRANSITION_LOOK + def.type, params: settingsOf(def, holder.clip[`${holder.side}Set`]) };
}
function lookedUp(type) {
  if (!type.startsWith(TRANSITION_LOOK)) return EFFECT_BY_TYPE.get(type);
  return TRANSITION_BY_TYPE.get(type.slice(TRANSITION_LOOK.length));
}
