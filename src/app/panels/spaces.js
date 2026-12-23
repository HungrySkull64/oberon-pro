'use strict';
// Spaces: layouts of their own for one kind of work, one press away: Color (G) and
// Sound (D). Going in and out keeps every layout as it was left, but
// what is in both stays in its place on the screen (dockKeepBorders).

const SPACES = {
  Color: { door: 'color-btn', key: 'G', about: 'everything for grading' },
  Sound: { door: 'sound-btn', key: 'D', about: 'mixer, loudness and repairs' },
};
const inSpace = (name) => layout.name === name;
const isSpace = (name) => Object.hasOwn(SPACES, name);

// Goes into a space, from another one too, or back to editing.
function toggleSpace(name) {
  const { tree, spaces } = layout;
  const left = dockCopy(tree);
  if (isSpace(layout.name)) spaces[layout.name] = left;
  else layout.aside = { tree: left, name: layout.name };
  const to = inSpace(name) ? layout.aside || { name: 'Edit' } : { name, tree: spaces[name] };
  changeLayout(dockKeepBorders(to.tree || namedLayout(to.name), left), to.name);
}

// ---------- The ways in and out ----------

const spaceDoors = () => Object.values(SPACES).map(({ door }) => $(door));

function setDoor(name, text, title) {
  const b = $(SPACES[name].door);
  b.textContent = text;
  b.title = title;
  b.removeAttribute('aria-label');
  b.classList.toggle('space-back', inSpace(name));
  return b;
}

// The ways into the spaces, beside Adjust, for a group's row of tabs.
function waysIn(node) {
  if (isSpace(layout.name) || !node.tabs.includes('fx')) return [];
  return Object.entries(SPACES).map(([name, { key, about }]) =>
    setDoor(name, name, `The ${name} space: ${about} (${key})`),
  );
}

// The way out: in every space at the far end of the top left row of tabs.
function wayOut(node) {
  const { name, full, tree } = layout;
  if (!isSpace(name) || (!full && node !== dockCorner(tree))) return [];
  const b = setDoor(name, '‹ Back', `Leave the ${name} space (${SPACES[name].key})`);
  // Left out where there is no room for it (layout.css).
  b.append(make('span', 'space-back-to', ' to editing'));
  b.setAttribute('aria-label', 'Back to editing');
  return [b];
}
