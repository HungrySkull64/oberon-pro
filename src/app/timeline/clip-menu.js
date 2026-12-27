'use strict';
// Right-clicking a clip on the timeline: a menu of what can be done to it (and
// to the other selected clips), with each item's shortcut beside it. The
// clicked clip is selected first if it wasn't, the way a file manager does it.

lanesEl.addEventListener('contextmenu', (e) => {
  const el = e.target.closest('.tl-clip');
  e.preventDefault();
  const t = snapFrame(timeAtX(e.clientX));
  if (!el) {
    openMenu(e.clientX, e.clientY, laneMenuItems(t));
    return;
  }
  const c = clipById(+el.dataset.id);
  if (!tl.selected.has(c.id)) {
    tl.selected = new Set(withLinked([c]).map((x) => x.id));
    selectionChanged();
  }
  openMenu(e.clientX, e.clientY, clipMenuItems(c, t));
});

// Everything for the clip right-clicked at time t.
function clipMenuItems(c, t) {
  const locked = trackLocked(c.track);
  const sel = selectedClips();
  const n = sel.length > 1 ? ` (${sel.length} clips)` : '';
  return [
    { heading: clipName(c) },
    ...(isSequence(c.m)
      ? [{ label: 'Open this sequence', keys: 'Double-click', action: () => showSequence(c.m) }]
      : []),
    ...linkItems(c, sel),
    { label: 'Cut here', keys: 'C', disabled: locked || !crosses(c, t), action: () => cutClipAt(c, t) },
    { line: true },
    { label: `Copy${n}`, keys: 'Ctrl+C', action: copySelected },
    { label: `Cut out${n}`, keys: 'Ctrl+X', disabled: locked, action: cutSelected },
    { label: 'Paste effects onto it', keys: 'Ctrl+Alt+V', disabled: locked, action: pasteAttributes },
    { label: `Delete${n}`, keys: 'Delete', disabled: locked, action: () => deleteSelected(false) },
    { label: 'Delete and close the gap', keys: 'Shift+Delete', disabled: locked, action: () => deleteSelected(true) },
    { line: true },
    { label: c.disabled ? 'Turn on' : 'Turn off', keys: 'Shift+E', disabled: locked, action: toggleEnable },
    {
      label: 'Add fades at both ends',
      keys: 'Shift+D',
      disabled: locked,
      action: () => addTransitions(['video', 'audio']),
    },
    { label: `Put in its own sequence${n}`, keys: 'Shift+N', disabled: locked, action: sequenceFromSelection },
    { label: 'Mark In and Out around it', keys: 'X', action: () => markAround(c) },
    { line: true },
    { label: `Speed (${speedLabel(c)})…`, keys: 'Ctrl+R', disabled: locked || isStill(c.m), action: openSpeed },
    { label: 'Play backwards', checked: !!c.back, disabled: locked || isStill(c.m), action: () => turnRound(c) },
    { label: 'Touch up…', keys: 'Shift+T', disabled: locked || !canTouchUp(c.m), action: () => openTouchup(c) },
    ...soundItems(c),
    ...(takesEffects(clipForEffect(c, 'video'), 'video')
      ? [
          ...(isMade(c)
            ? [{ label: 'Stick to a subject…', disabled: locked, action: () => stickToSubject(c) }]
            : [
                { label: 'Isolate a subject…', disabled: locked || !canIsolate(c), action: isolateSubject },
                { label: 'Blur a subject…', disabled: locked || !canIsolate(c), action: blurSubject },
              ]),
          { label: 'Steady shaky footage', disabled: locked || c.m.kind !== 'video', action: steadyClip },
          { label: 'Cut to a shape', disabled: locked, action: cutToAShape },
          { label: 'Fill the frame, follow the subject', disabled: locked, action: reframeClip },
        ]
      : []),
    { label: 'Adjust its effects…', keys: 'Shift+5', action: () => showPanel('fx') },
    ...(isMade(c) ? [] : [{ label: 'Show in Media', action: () => showInMedia(c) }]),
    ...driftwaveItems(c.m, isMade(c) ? 0 : srcTime(c, t)),
  ];
}

// Cuts this clip where it was right-clicked, with its linked half if Linked is on.
function cutClipAt(c, t) {
  const hit = clipsToCut(c, snapFrame(t), 'linked');
  if (!hit.length) return;
  commit();
  for (const x of hit) splitClip(x, snapFrame(t));
  timelineChanged();
}

// Linking: split picture and sound apart, join them, or pick just one half.
function linkItems(c, sel) {
  const other = linkedClip(c);
  if (other) {
    const half = (x) => (trackKind(x.track) === 'video' ? 'picture' : 'sound');
    return [
      { label: 'Unlink picture and sound', keys: 'Ctrl+L', action: toggleLink },
      { label: `Select only the ${half(c)}`, keys: 'Alt+click', action: () => selectOnly(c) },
      { label: `Select only the ${half(other)}`, action: () => selectOnly(other) },
      { line: true },
    ];
  }
  const canLink = sel.length === 2 && sel[0].m === sel[1].m && trackKind(sel[0].track) !== trackKind(sel[1].track);
  return canLink ? [{ label: 'Link picture and sound', keys: 'Ctrl+L', action: toggleLink }, { line: true }] : [];
}

// For clips with sound: the Sound panel, and mixing one song into the next.
function soundItems(c) {
  const sound = takesEffects(c, 'audio') ? c : linkedClip(c);
  if (!sound || !takesEffects(sound, 'audio')) return [];
  return [
    { label: 'Edit sound…', keys: 'Shift+6', action: () => openSoundPanel(sound) },
    {
      label: 'Blend into the next song',
      disabled: trackLocked(sound.track) || !nextOnTrack(sound),
      action: () => blendWithNext(sound),
    },
  ];
}

function laneMenuItems(t) {
  return [
    { label: 'Paste here', keys: 'Ctrl+V', action: () => pasteAt(t) },
    { label: 'Select all', keys: 'Ctrl+A', action: () => selectWhere(() => true) },
    { label: 'Select everything after this point', action: () => selectWhere((c) => clipEnd(c) > t) },
    { line: true },
    { label: 'Add video track', action: () => addTrackOf('video') },
    { label: 'Add audio track', action: () => addTrackOf('audio') },
  ];
}

function selectOnly(c) {
  tl.selected = new Set([c.id]);
  selectionChanged();
}

function selectWhere(test) {
  tl.selected = new Set(tl.clips.filter((c) => unlocked(c) && test(c)).map((c) => c.id));
  selectionChanged();
}

function pasteAt(t) {
  programSeek(t);
  paste();
}

function showInMedia(c) {
  showPanel('media');
  if (isSequence(c.m)) {
    bin.picked = new Set([c.m]);
    showPicked();
    return;
  }
  const i = media.indexOf(c.m);
  if (i >= 0) selectMedia(i);
}
