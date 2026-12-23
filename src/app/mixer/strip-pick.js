'use strict';
// The strip picked in the mixer: the Adjust panel shows its effects, and what is added
// from the Effects panel goes on it. Picking a clip lets go of it.

const stripPick = { id: null };

function pickedStrip() {
  if (stripPick.id === null || tl.selected.size || tl.trans || !stripOf(stripPick.id)) return null;
  return stripPick.id;
}

// What the Adjust panel is about: a strip, a clip, or a linked pair of them.
const adjusting = () => (pickedStrip() ? [stripClip(pickedStrip())] : adjustedClips());

function pickStrip(id) {
  tl.selected.clear();
  tl.trans = null;
  stripPick.id = id;
  selectionChanged();
  revealPanel('fx');
}

function putOnStrip(id, item) {
  if (item.kind !== 'audio') {
    setStatusHint(`${stripName(id)} takes sound effects. Select a clip for this one`);
    return;
  }
  const c = stripClip(id);
  const e = { ...newEffect(item.type, c, tl.playhead) };
  e.params = { ...e.params, ...item.params };
  commit();
  c.effects = withEffect(c.effects, e);
  adjust.focus = e.id;
  pickStrip(id);
  lookChanged();
  const what = id === MIX ? 'the whole mix' : `everything on ${stripName(id)}`;
  setStatusHint(`${EFFECT_BY_TYPE.get(item.type).name} added to ${what}`);
}
