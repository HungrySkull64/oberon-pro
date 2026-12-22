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
  renameBinFolder(f);
}

function renameBinFolder(f) {
  const li = [...binList.children].find((x) => x.binThing === f);
  if (!li) return;
  const box = make('input', 'bin-rename');
  box.value = f.name;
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
    if (keep && name) f.name = binFreeName(binFolders, f.parent, name, f);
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
  for (const f of things.filter(isFolder)) binDropFolder(binFolders, media, f);
  for (const m of things.filter((x) => media.includes(x))) {
    if (tl.clips.some((c) => c.m === m)) used++;
    else media.splice(media.indexOf(m), 1);
  }
  if (used)
    setStatusHint(
      `${used} clip${used > 1 ? 's are' : ' is'} on the timeline, so ${used > 1 ? 'they stay' : 'it stays'} in Media`,
    );
  renderBin();
}

$('bin-new').addEventListener('click', () => newBinFolder());
$('bin-sort').addEventListener('click', () => {
  binSortByKind(binFolders, media);
  renderBin();
});

// Only for a single clip.
const oneClipItems = (m) => [
  ...(canTouchUp(m) ? [{ label: 'Touch up…', action: () => openTouchup(null, m) }] : []),
  ...driftwaveItems(m),
];

$('bin').addEventListener('contextmenu', (e) => {
  if (e.target.closest('input')) return;
  e.preventDefault();
  const x = binThingAt(e.target);
  if (!x) bin.picked.clear();
  else if (!bin.picked.has(x)) bin.picked = new Set([x]);
  showPicked();
  const things = [...bin.picked];
  const items = [];
  if (x && isFolder(x) && things.length === 1) {
    items.push(
      { label: 'Rename', action: () => renameBinFolder(x) },
      { label: 'New folder inside', action: () => newBinFolder([], x.id) },
    );
  } else if (things.length) {
    items.push({ label: 'New folder with selection', action: () => newBinFolder(things, null) });
  } else {
    items.push(
      { label: 'New folder', action: () => newBinFolder([], null) },
      { label: 'Import…', action: importMedia },
    );
  }
  if (x && things.length === 1) items.push(...oneClipItems(x));
  if (x && x.missing) items.push({ label: 'Find file…', action: () => findMissing(x) });
  if (things.length) items.push({ label: 'Remove from Media', action: () => removeFromBin(things) });
  openMenu(e.clientX, e.clientY, items);
});

// Keys while the bin has focus; anything else goes on to the usual shortcuts.
binList.addEventListener('keydown', (e) => {
  const things = [...bin.picked];
  if ((e.key === 'Delete' || e.key === 'Backspace') && things.length) removeFromBin(things);
  else if (e.key === 'F2' && things.length === 1 && isFolder(things[0])) renameBinFolder(things[0]);
  else return;
  e.preventDefault();
  e.stopPropagation();
});
