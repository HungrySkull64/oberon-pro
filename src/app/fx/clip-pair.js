'use strict';
// Effects on linked clips: picture effects go on the picture half and sound
// effects on the sound half, whichever half they were put on. No page elements.

// Can this clip take effects of this kind ('video' or 'audio')?
function takesEffects(c, kind) {
  if (kind === 'layer') return false; // a made clip has its own, and only that
  if (kind === 'video') return trackKind(c.track) === 'video' && c.use !== 'audio';
  return !!(c.m.info && c.m.info.audio) && c.use !== 'video';
}

// Where something dropped on c goes: c itself, or its other half if only that
// can take it. Transitions stay where they are put.
function clipForEffect(c, kind) {
  if (kind === 'transition' || takesEffects(c, kind)) return c;
  const half = linkedClip(c);
  return half && takesEffects(half, kind) ? half : c;
}

// The clips the Adjust panel shows: the one selected, or a linked pair with its
// picture first. Empty when nothing, or too much, is selected.
function adjustedClips() {
  const sel = selectedClips();
  if (sel.length === 1) return sel;
  if (sel.length !== 2 || linkedClip(sel[0]) !== sel[1]) return [];
  return trackKind(sel[0].track) === 'video' ? sel : [sel[1], sel[0]];
}

// How many clips a person would count: a linked pair is one.
const countClips = (clips) => new Set(clips.map((c) => (c.link ? `link${c.link}` : c.id))).size;

// Clip c's effects after pasting those of `from` (a copied clip, or both halves of
// one). Kinds that `from` could not have had are left as they were.
function pastedEffects(c, from) {
  const kindOf = (e) => EFFECT_BY_TYPE.get(e.type).kind;
  const replaced = (kind) => takesEffects(c, kind) && from.some((x) => takesEffects(x, kind));
  const kept = c.effects.filter((e) => !replaced(kindOf(e)));
  const added = from.flatMap((x) => x.effects).filter((e) => replaced(kindOf(e)));
  return [...kept, ...added];
}
