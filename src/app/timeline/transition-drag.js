'use strict';
// The mouse on a transition: a click picks it, dragging an edge changes its
// length, dragging the middle slides it over the cut, and a right-click gives
// its menu. These listeners hear the mouse before the clips do (drag.js) and
// keep to themselves only what happens on a transition's grip.

// The drag going on, or null: { holders, was: their clips as they were, where,
// t0: the time grabbed, moved, pts: where it can snap }.
let transDrag = null;

// The transition under the mouse and which part of it: 'from', 'to' or 'body'.
// Null at a clip's own edge, which stays the clip's to trim.
function transitionAt(e) {
  const grip = tl.tool === 'select' && e.target.closest('.tl-trans-grip');
  const clip = grip && clipById(+grip.dataset.clip);
  if (!clip || !unlocked(clip)) return null;
  const holder = { clip, side: grip.dataset.side };
  const { from, to } = transitionSpan(holder);
  const x = xOf(timeAtX(e.clientX));
  const near = Math.min(EDGE, Math.max(8, xOf(to - from)) / 4);
  const joined = joinsClips(holder);
  if (x - xOf(from) < near) return joined || holder.side === 'tout' ? { holder, where: 'from' } : null;
  if (xOf(to) - x < near) return joined || holder.side === 'tin' ? { holder, where: 'to' } : null;
  return { holder, where: 'body' };
}

lanesEl.addEventListener(
  'pointerdown',
  (e) => {
    const at = e.button === 0 && transitionAt(e);
    if (!at) {
      if (e.button === 0) tl.trans = null;
      return;
    }
    e.stopPropagation();
    lanesEl.setPointerCapture(e.pointerId);
    setMode('timeline');
    pickTransition(at.holder, e.altKey);
    const holders = pickedTransitions();
    const span = transitionSpan(at.holder);
    transDrag = {
      holders,
      was: holders.map((h) => ({ ...h.clip })),
      where: at.where,
      t0: timeAtX(e.clientX),
      x0: e.clientX,
      grabbed: at.where === 'body' ? span.from : span[at.where],
      moved: false,
      pts: snapPoints(new Set()),
    };
    selectionChanged();
    revealPanel('fx');
  },
  true,
);

lanesEl.addEventListener(
  'pointermove',
  (e) => {
    if (transDrag) {
      e.stopPropagation();
      dragTransition(e);
      return;
    }
    const at = !drag && transitionAt(e);
    if (!at) return;
    e.stopPropagation();
    const slides = at.where === 'body' && joinsClips(at.holder);
    lanesEl.style.cursor = at.where !== 'body' ? 'col-resize' : slides ? 'grab' : 'pointer';
  },
  true,
);

function dragTransition(e) {
  const d = transDrag;
  if (!d.moved && Math.abs(e.clientX - d.x0) < 3) return;
  if (!d.moved) commit();
  d.moved = true;
  const h = snapHit(d.grabbed + timeAtX(e.clientX) - d.t0, d.pts);
  showSnap(h.hit ? h.t : null);
  d.holders.forEach((holder, i) => {
    Object.assign(holder.clip, d.was[i]); // each move starts from how it was
    if (d.where !== 'body') stretchTransition(holder, d.where, h.t, e.shiftKey);
    else if (joinsClips(holder)) slideTransition(holder, h.t);
  });
  const { clip, side } = d.holders[0];
  setStatusHint(`${transitionName(d.holders[0])}: ${clip[side].toFixed(2)} s`);
  renderClips();
  renderEffects();
  redrawProgram();
}

function letTransitionGo(e) {
  if (!transDrag) return;
  e.stopPropagation();
  const { moved } = transDrag;
  transDrag = null;
  showSnap(null);
  if (moved) timelineChanged();
}
lanesEl.addEventListener('pointerup', letTransitionGo, true);
lanesEl.addEventListener('pointercancel', letTransitionGo, true);

// ---------- Its menu ----------

lanesEl.addEventListener(
  'contextmenu',
  (e) => {
    const at = transitionAt(e);
    if (!at) return;
    e.preventDefault();
    e.stopPropagation();
    pickTransition(at.holder, e.altKey);
    selectionChanged();
    openMenu(e.clientX, e.clientY, transitionMenu(pickedTransitions(), [e.clientX, e.clientY]));
  },
  true,
);

// The styles of a picture transition are listed by group: each opens in the menu's place.
function styleGroups(holder, at) {
  const now = TRANSITION_BY_TYPE.get(kindOf(holder));
  const put = (type) => () => {
    commit();
    setKind(holder, type);
    timelineChanged();
  };
  const open = (group, list) => () =>
    openMenu(...at, [
      { heading: group },
      ...list.map(({ type, name, about }) => ({
        label: name,
        title: about,
        checked: type === now.type,
        action: put(type),
      })),
    ]);
  return TRANSITION_GROUPS.map(([group, list]) => ({
    label: `${group} ›`,
    checked: group === now.group,
    action: open(group, list),
  }));
}

// `at`: where it opens.
function transitionMenu(holders, at) {
  const change = (set) => () => {
    commit();
    holders.forEach(set);
    timelineChanged();
  };
  const picture = holders.find(({ clip }) => trackKind(clip.track) === 'video');
  const sound = holders.find((h) => trackKind(h.clip.track) === 'audio' && joinsClips(h));
  const soundStyles = !sound
    ? []
    : SOUND_STYLES.map(([type, label]) => ({
        label,
        checked: soundStyleOf(sound.clip) === type,
        action: change((h) => {
          if (h === sound) setSoundStyle(h.clip, type);
        }),
      }));
  const lengths = [0.25, 0.5, 1, 2].map((s) => ({
    label: `${s} s`,
    checked: Math.abs(holders[0].clip[holders[0].side] - s) < frameDur() / 2,
    action: change((h) => {
      h.clip[h.side] = s;
    }),
  }));
  return [
    ...(picture ? [{ heading: 'Style' }, ...styleGroups(picture, at)] : []),
    ...(sound ? [{ heading: 'Sound' }, ...soundStyles] : []),
    { heading: 'Length' },
    ...lengths,
    { line: true },
    { label: 'Remove', keys: 'Delete', action: () => removeTransitions(holders) },
  ];
}
