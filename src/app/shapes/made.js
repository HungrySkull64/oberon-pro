'use strict';
// Clips made in the app: text and shapes. They are clips like any other, but have
// no file. What they are is the first of their effects, a 'text' or 'shape' (kind
// 'layer' in fx/catalog.js), so its controls, keyframes, looks and undo work like
// any effect's. No page elements here.

// Stands where other clips have their media.
const MADE_MEDIA = { kind: 'made', name: 'Made here', path: '', info: {} };

const isMade = (c) => c?.m?.kind === 'made';
const isLayerKind = (e) => EFFECT_BY_TYPE.get(e.type).kind === 'layer';
// The effect that says what a made clip is.
const madeEffect = (c) => c.effects.find(isLayerKind);

// What to call a clip: its file's name, its words, or its shape.
function clipName(c) {
  if (!isMade(c)) return c.m.name;
  const { type, params } = madeEffect(c);
  if (type === 'text') return params.words.trim().replace(/\s+/g, ' ') || 'Text';
  return SHAPE_KINDS.find(([shape]) => shape === params.shape)[1];
}

// The effects added to a clip, without what it is.
const addedEffects = (c) => c.effects.filter((e) => !isLayerKind(e));

// How a made clip is used at timeline time t: 'show', 'keep' or 'hole' (LAYER_USES).
const madeUse = (c, t) => paramsAt(madeEffect(c), mediaTime(c, t)).use;

// The layers whose pictures come from files, so need decoding.
const fromFiles = (layers) => layers.filter((l) => !isMade(l.clip));
