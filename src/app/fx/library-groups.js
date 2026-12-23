'use strict';
// The groups in the Effects panel: each has a heading that folds it away or opens
// it, so a long list can be looked over by name.

// Folded groups, by name. The Sound tab starts with only its first one open.
const foldedGroups = new Set(SOUND_GROUPS.slice(1).map(([group]) => group));

function showLibraryTab(id) {
  library.tab = id;
  for (const b of $('fx-library').querySelectorAll('.lib-tabs button')) showPressed(b, b.dataset.tab === id);
  renderLibraryItems();
}

// The heading and tiles of one group. `open`: whatever was folded, as when searching.
function libraryGroup(group, items, open) {
  const box = make('div', 'lib-group');
  const head = make('button', 'fx-section lib-group-head', group);
  head.append(make('span', 'lib-count', items.length));
  const grid = make('div', 'lib-grid');
  grid.append(...items.map(tileFor));
  const show = () => {
    const closed = !open && foldedGroups.has(group);
    box.classList.toggle('closed', closed);
    head.setAttribute('aria-expanded', !closed);
  };
  head.addEventListener('click', () => {
    if (!foldedGroups.delete(group)) foldedGroups.add(group);
    show();
  });
  show();
  box.append(head, grid);
  return box;
}

// Mixing songs is a transition, though people look for it among the sound effects.
function mixingHint() {
  const b = make('button', 'lib-hint', 'Mixing two songs? See Transitions');
  b.addEventListener('click', () => showLibraryTab('transition'));
  return b;
}
