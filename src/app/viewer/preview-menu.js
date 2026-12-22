'use strict';
// The preview's right-click menu: things to do with the clip under the mouse,
// the picture as a whole, and how it is shown.

// The top clip whose picture is under the mouse, or null.
function clipOnScreen(e) {
  const r = canvas.getBoundingClientRect();
  const place = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  const hit = layersAt(tl.playhead)
    .reverse()
    .find(({ clip, t }) => {
      const v = clip.m.info && clip.m.info.video;
      return v && onPicture(clipPlacement(clip, t), { w: v.width, h: v.height }, unitFrame(project), place);
    });
  return hit ? hit.clip : null;
}

function pickClip(c) {
  tl.selected = new Set(withLinked([c]).map((x) => x.id));
  renderTimeline();
  renderEffects();
  revealPanel('fx');
}

// Puts a clip in the middle at `size` percent, not turned. It goes into the
// clip's Transform effect, so it shows in Adjust and can be changed there.
// Keyframes for its place and size would fight it, so they go.
function placeClip(c, size) {
  const place = { x: 0, y: 0, scale: size, rotation: 0 };
  let effects = c.effects;
  const old = findEffect(c, 'transform');
  if (old) for (const [key, v] of Object.entries(place)) effects = withKeys(effects, old.id, key, [], v);
  else effects = [makeEffect('transform', place), ...effects.filter((e) => e.type !== 'transform')];
  tl.selected = new Set(withLinked([c]).map((x) => x.id));
  changeEffects(c, effects);
}

function clipItems(c) {
  const v = c.m.info.video;
  const locked = trackLocked(c.track);
  return [
    { heading: c.m.name },
    { label: 'Select this clip', disabled: locked, action: () => pickClip(c) },
    {
      label: 'Fill the frame',
      title: 'As big as needed to leave no black edges',
      disabled: locked,
      action: () => placeClip(c, fillingSize({ w: v.width, h: v.height }, project)),
    },
    {
      label: 'Fit in the frame',
      title: 'The whole picture, in the middle',
      disabled: locked,
      action: () => placeClip(c, 100),
    },
    {
      label: 'Cut here',
      disabled: locked || !crosses(c, snapFrame(tl.playhead)),
      action: () => {
        pickClip(c);
        splitAt(tl.playhead, false);
      },
    },
    { line: true },
  ];
}

const sourceItems = () => [
  { heading: src.m.name },
  { label: 'Insert at the playhead', keys: ',', action: () => sourceToTimeline(true) },
  { label: 'Overwrite at the playhead', keys: '.', action: () => sourceToTimeline(false) },
  { label: 'Add to the end', action: () => appendToTimeline(src.m) },
  { label: 'Back to the edit', keys: 'Esc', action: () => setMode('timeline') },
  { line: true },
];

const pictureItems = () => [
  { label: 'Save this picture…', disabled: !hasPicture(), action: saveFrame },
  { label: 'Copy this picture', disabled: !hasPicture(), action: copyFrame },
  { line: true },
];

function markItems() {
  const { in: from, out: to } = view.mode === 'source' ? sourceMarksFor(src.m) : { in: tl.markIn, out: tl.markOut };
  const act = (what) => () => {
    activeMode()[what]();
    refreshTransport();
  };
  return [
    { label: 'Mark In here', keys: 'I', action: act('markIn') },
    { label: 'Mark Out here', keys: 'O', action: act('markOut') },
    { label: 'Clear In and Out', disabled: from === null && to === null, action: act('clearMarks') },
    { line: true },
  ];
}

const guideItems = () => [
  { heading: 'Guides' },
  ...Object.entries(GUIDES).map(([name, label]) => ({
    label,
    checked: guides.on.has(name),
    title:
      name === 'safe' ? 'Keep words and faces inside, clear of the buttons phone apps lay over a video' : undefined,
    action: () => guides.toggle(name),
  })),
  { line: true },
];

const viewItems = () => [
  { label: 'Zoom in', action: () => viewZoom.by(1.5) },
  { label: 'Fit the picture', keys: 'H', disabled: viewZoom.z === 1, action: () => viewZoom.fit() },
  { label: document.fullscreenElement ? 'Leave full screen' : 'Full screen', keys: 'F', action: toggleFullScreen },
];

$('screen').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (view.mode === 'source') {
    const marks = src.m.kind === 'image' ? [] : markItems();
    openMenu(e.clientX, e.clientY, [...sourceItems(), ...marks, ...pictureItems(), ...qualityItems(), ...viewItems()]);
    return;
  }
  const c = clipOnScreen(e);
  const items = [
    ...(c ? clipItems(c) : []),
    ...pictureItems(),
    ...markItems(),
    ...guideItems(),
    ...qualityItems(),
    ...viewItems(),
  ];
  openMenu(e.clientX, e.clientY, items);
});
