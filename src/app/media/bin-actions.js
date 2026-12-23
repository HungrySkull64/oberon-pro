'use strict';
// What you can do in the media bin: make, name and remove folders, the
// right-click menu, and the keys that work while the bin has focus.

// Makes a folder and lets you name it. Clips given go straight in.
function newBinFolder(things = [], parent = importFolder()) {
  const f = binAddFolder(binFolders, 'New folder', parent);
  const up = binFolders.find((x) => x.id === parent);
  if (up) up.open = true;
  binMove(binFolders, things, f.id);
  bin.picked = new Set([f]);
  renderBin();
  renameInBin(f);
}

// Lets you type a new name for a folder or a sequence.
function renameInBin(f) {
  const li = [...binList.children].find((x) => x.binThing === f);
  if (!li) return;
  const box = make('input', 'bin-rename');
  box.value = f.name;
  sayAs(box, `Name of ${f.name}`);
  box.maxLength = 80;
  bin.renaming = f;
  li.draggable = false;
  li.querySelector('.bin-name').replaceWith(box);
  li.scrollIntoView({ block: 'nearest' });
  box.focus();
  box.select();
  const done = (keep) => {
    if (bin.renaming !== f) return;
    bin.renaming = null;
    const name = box.value.trim();
    if (keep && name && isSequence(f)) renameSequence(f, name);
    else if (keep && name) f.name = binFreeName(binFolders, f.parent, name, f);
    renderBin();
    binList.focus();
  };
  box.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing here isn't a shortcut
    if (e.key === 'Enter') done(true);
    if (e.key === 'Escape') done(false);
  });
  box.addEventListener('blur', () => done(true));
}

// Takes things out of the bin. Files on disk are never touched, a folder's
// clips move up a level, and clips in use on the timeline stay.
function removeFromBin(things) {
  let used = 0;
  things.filter((x) => !isFolder(x) && isSequence(x)).forEach(deleteSequence);
  for (const f of things.filter(isFolder)) binDropFolder(binFolders, [...sequences, ...media], f);
  for (const m of things.filter((x) => media.includes(x))) {
    if (usesOf(m).length) used++;
    else media.splice(media.indexOf(m), 1);
  }
  if (used)
    setStatusHint(
      `${used} clip${used > 1 ? 's are' : ' is'} on the timeline, so ${used > 1 ? 'they stay' : 'it stays'} in Media`,
    );
  renderBin();
}

$('bin-new').addEventListener('click', () => newBinFolder());
$('bin-sequence').addEventListener('click', () => newSequence(importFolder()));
$('bin-sequence-more').addEventListener('click', () => {
  const r = $('bin-sequence').getBoundingClientRect();
  openMenu(r.left, r.bottom + 2, newSequenceItems(importFolder()));
});
$('bin-sort').addEventListener('click', () => {
  binSortByKind(binFolders, media);
  renderBin();
});

const newSequenceItems = (folder = null) => [
  { label: 'New sequence', keys: 'Ctrl+N', action: () => newSequence(folder) },
  { label: 'New social media clip…', keys: 'Shift+C', title: SOCIAL_ABOUT, action: () => openSocial() },
];

// Only for a single clip.
const oneClipItems = (m) => [
  ...(canTouchUp(m) ? [{ label: 'Touch up…', action: () => openTouchup(null, m) }] : []),
  ...driftwaveItems(m),
];

const sequenceItems = (s) => [
  { label: 'Open', action: () => showSequence(s) },
  {
    label: `Place at the end of ${stage.now.name}`,
    disabled: !!placingTrouble(s),
    action: () => appendToTimeline(s),
  },
  ...sequenceMenu(s, () => renameInBin(s)),
];

// For what is picked, x being the one under the mouse.
function binMenuItems(x, things) {
  if (!things.length)
    return [
      ...newSequenceItems(),
      { label: 'New folder', action: () => newBinFolder([], null) },
      { label: 'Import…', action: importMedia },
    ];
  const one = things.length === 1;
  const remove = { label: 'Remove from Media', action: () => removeFromBin(things) };
  if (one && isFolder(x))
    return [
      { label: 'Rename', action: () => renameInBin(x) },
      { label: 'New folder inside', action: () => newBinFolder([], x.id) },
      remove,
    ];
  if (one && isSequence(x)) return sequenceItems(x);
  return [
    { label: 'New folder with selection', action: () => newBinFolder(things, null) },
    ...socialItems(things),
    ...(one ? oneClipItems(x) : []),
    ...(x.missing ? [{ label: 'Find file…', action: () => findMissing(x) }] : []),
    remove,
  ];
}

$('bin').addEventListener('contextmenu', (e) => {
  if (e.target.closest('input')) return;
  e.preventDefault();
  const x = binThingAt(e.target);
  if (!x) bin.picked.clear();
  else if (!bin.picked.has(x)) bin.picked = new Set([x]);
  showPicked();
  openMenu(e.clientX, e.clientY, binMenuItems(x, [...bin.picked]));
});

// Keys while the bin has focus; anything else goes on to the usual shortcuts.
binList.addEventListener('keydown', (e) => {
  const things = [...bin.picked];
  if ((e.key === 'Delete' || e.key === 'Backspace') && things.length) removeFromBin(things);
  else if (e.key === 'F2' && things.length === 1 && (isFolder(things[0]) || isSequence(things[0])))
    renameInBin(things[0]);
  else return;
  e.preventDefault();
  e.stopPropagation();
});
