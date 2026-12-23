'use strict';
// The preview's right-click menu: things to do with the clip under the mouse,
// the picture as a whole, and how it is shown.

// Is the mouse on this clip's picture?
function mouseOnClip({ clip, t }, e) {
  if (isMade(clip)) return inBox(madeBox(clip, t), placeOnClip(clip, e));
  const r = canvas.getBoundingClientRect();
  const place = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  if (findEffect(clip, 'reframe')) return onPicture(clipPlacement(clip, t), project, project, place);
  const v = clip.m.info && clip.m.info.video;
  return v && onPicture(clipPlacement(clip, t), { w: v.width, h: v.height }, unitFrame(project), place);
}

// The top clip whose picture is under the mouse, or null.
function clipOnScreen(e) {
  const hit = layersAt(tl.playhead)
    .reverse()
    .find((l) => mouseOnClip(l, e));
  return hit ? hit.clip : null;
}

function pickClip(c) {
  tl.selected = new Set(withLinked([c]).map((x) => x.id));
  selectionChanged();
  revealPanel('fx');
}

// Sets controls of effect `id` of a clip for good: keyframes for them would fight
// it, so they go.
const settled = (effects, id, values) =>
  Object.entries(values).reduce((list, [key, v]) => withKeys(list, id, key, [], v), effects);

// Puts a clip in the middle at `size` percent, not turned. It goes into the
// clip's Transform effect, so it shows in Adjust and can be changed there. Reframe would
// fill the frame first, so it goes.
function placeClip(c, size) {
  const place = { x: 0, y: 0, scale: size, rotation: 0 };
  const old = findEffect(c, 'transform');
  const effects = old
    ? settled(c.effects, old.id, place)
    : [makeEffect('transform', place), ...c.effects.filter((e) => e.type !== 'transform')];
  const kept = effects.filter((e) => e.type !== 'reframe');
  tl.selected = new Set(withLinked([c]).map((x) => x.id));
  changeEffects(c, kept);
}

// Sizes and places for a clip with a file.
function pictureSizeItems(c) {
  const v = c.m.info.video;
  return [
    {
      label: 'Fill the frame',
      title: 'As big as needed to leave no black edges',
      action: () => placeClip(c, fillingSize({ w: v.width, h: v.height }, project)),
    },
    { label: 'Fit in the frame', title: 'The whole picture, in the middle', action: () => placeClip(c, 100) },
  ];
}

// The same for text and shapes, which have a place and size of their own.
function madeSizeItems(c) {
  const e = madeEffect(c);
  const put = (values) => () => {
    tl.selected = new Set([c.id]);
    changeEffects(c, settled(c.effects, e.id, values));
  };
  const items = [{ label: 'Put it in the middle', action: put({ x: 0, y: 0 }) }];
  if (e.type === 'text') return [{ label: 'Edit the words', action: () => (pickClip(c), editWords()) }, ...items];
  return [{ label: 'Fill the frame', action: put({ x: 0, y: 0, turn: 0, ...unitFrame(project) }) }, ...items];
}

function clipItems(c) {
  const locked = trackLocked(c.track);
  return [
    { heading: clipName(c) },
    { label: 'Select this clip', disabled: locked, action: () => pickClip(c) },
    ...(isMade(c) ? madeSizeItems(c) : pictureSizeItems(c)).map((it) => ({ ...it, disabled: locked })),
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
  ...driftwaveItems(src.m, src.time),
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
