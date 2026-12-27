'use strict';
// Puts effects and transitions on clips: which clips can take one, why one
// can't, and adding it. They come from the Effects panel (library.js), by
// double-click or drop (library-drop.js).

function fxDef({ kind, type, sound }) {
  if (kind !== 'transition') return EFFECT_BY_TYPE.get(type);
  return (sound ? SOUND_TRANSITION_BY_TYPE : TRANSITION_BY_TYPE).get(type);
}
// Where something dropped on c goes: the half of a linked pair that can take it.
const fxTarget = (c, item) => clipForEffect(c, item.sound ? 'audio' : item.kind);

// Why this can't go on that clip, or null if it can.
function fxRefusal(c, item) {
  if (trackLocked(c.track)) return `${trackLabel(trackById(c.track))} is locked`;
  const { name, needsMedia, needsVideo } = fxDef(item);
  if (needsMedia && !['video', 'image'].includes(c.m.kind)) return `${name} works on videos and pictures`;
  if (needsVideo && c.m.kind !== 'video') return `${name} works on videos`;
  if (item.sound) return takesEffects(c, 'audio') ? null : `${name} goes between two sounds`;
  if (item.kind === 'transition' || takesEffects(c, item.kind)) return null;
  if (item.kind === 'video') return `${name} works on pictures, not sound`;
  return c.use === 'video'
    ? `${name} goes on the sound, and this clip is only the picture`
    : `${clipName(c)} has no sound`;
}

// Puts something on the clips given, or on those selected. A transition restyles
// the one picked on the timeline, if there is one. With a strip of the mixer picked, that
// takes it.
function addFx(item, clips) {
  if (!clips && pickedStrip()) {
    putOnStrip(pickedStrip(), item);
    return;
  }
  const picked = item.kind === 'transition' ? pickedTransitions() : [];
  if (item.sound) addSoundTransition(item, picked, clips || clipsForFx(item));
  else if (picked.length) restyleTransitions(picked, item);
  else putOnClips(clips || clipsForFx(item), item);
}

// Between two sounds: restyles the one picked, or mixes a clip with the next one
// (end 'tin': with the one before).
function addSoundTransition(item, picked, clips, end) {
  const own = picked.find((h) => trackKind(h.clip.track) === 'audio' && joinsClips(h));
  const c = own ? own.clip : clips.map((x) => fxTarget(x, item)).find((x) => !fxRefusal(x, item));
  if (!c) {
    setStatusHint('Select a sound on the timeline first');
    return;
  }
  const before = tl.clips.filter((x) => nextOnTrack(x) === c).sort((a, b) => b.start - a.start)[0];
  const first = own || end === 'tin' || (!end && !nextOnTrack(c)) ? before : c;
  revealPanel('fx');
  if (item.type !== 'dissolve') blendWithNext(first || c, item.type);
  else if (own) restyleSound(c, item);
  else {
    commit();
    putTransitions([c], 'dissolve', end || 'tout');
    setStatusHint('Crossfade added. Drag its edges on the timeline to make it longer or shorter');
  }
}

function restyleSound(c, item) {
  commit();
  setSoundStyle(c, item.type);
  timelineChanged();
  setStatusHint(`Changed to ${item.name}`);
}

// Gives the transition picked on the timeline another style.
function restyleTransitions(holders, item) {
  commit();
  for (const h of holders) if (trackKind(h.clip.track) === 'video') setKind(h, item.type);
  timelineChanged();
  setStatusHint(`Changed to ${fxDef(item).name}`);
}

// On one end of the clips, which then is the transition picked, or on both ends.
function putTransitions(clips, style, end) {
  for (const c of clips) {
    const type = trackKind(c.track) === 'audio' ? 'dissolve' : style;
    for (const side of end ? [end] : ['tin', 'tout']) setTransition(c, side, type);
  }
  if (end) pickTransition(transitionHolder(clips[0], end));
  timelineChanged();
}

// The effect of this type that was put on clip c last, which has the highest id.
const addedLast = (c, type) => c.effects.filter((e) => e.type === type).sort((a, b) => b.id - a.id)[0];

// end: which end of the clip a transition goes on ('tin' or 'tout'); both if not given.
function putOnClips(clips, item, end) {
  const targets = [...new Set(clips.map((c) => fxTarget(c, item)))];
  const ok = targets.filter((c) => !fxRefusal(c, item));
  if (!ok.length) {
    setStatusHint(targets.length ? fxRefusal(targets[0], item) : 'Select a clip on the timeline first');
    return;
  }
  commit();
  const name = fxDef(item).name;
  if (item.kind === 'transition') {
    putTransitions(ok, item.type, end);
  } else {
    for (const c of ok) {
      const e = newEffect(item.type, c, tl.playhead);
      Object.assign(e.params, item.params);
      c.effects = withEffect(c.effects, e);
      adjust.focus = e.id;
    }
    lookChanged();
    for (const c of ok) if (fxDef(item).tune) tuneEffect(c, c.effects.at(-1).id);
  }
  if (!gradeShowing() || fxDef(item).group !== 'Color') revealPanel('fx');
  else gradePanel.step = adjust.focus;
  const count = countClips(ok);
  setStatusHint(`${name} added to ${count > 1 ? `${count} clips` : clipName(ok[0])}`);
  if (item.kind === 'transition') return;
  if (fxDef(item).setUp) fxDef(item).setUp(ok[0], addedLast(ok[0], item.type).id);
  const cards = $('fx-body').querySelectorAll(`.fx-card.${item.kind}`);
  cards[cards.length - 1]?.scrollIntoView({ block: 'nearest' });
}

// The selected clips, or the top one under the playhead that can take it.
function clipsForFx(item) {
  const sel = tl.clips.filter((c) => tl.selected.has(c.id));
  if (sel.length) return sel;
  const under = TRACKS.map((tr) => tl.clips.find((c) => c.track === tr.id && isAt(c, tl.playhead))).filter(
    (c) => c && !fxRefusal(c, item),
  );
  if (under.length) {
    const found = withLinked([under[0]]);
    tl.selected = new Set(found.map((c) => c.id));
    return found;
  }
  return [];
}
