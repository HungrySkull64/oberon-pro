'use strict';
// Spaces: layouts of their own for one kind of work, one press away: Color (G) and
// Sound (D). Going in and out keeps every layout as it was left.

// `back`: the panel in there whose tabs have the way out beside them.
const SPACES = {
  Color: { door: 'color-btn', back: 'grade', key: 'G', about: 'everything for grading' },
  Sound: { door: 'sound-btn', back: 'fx', key: 'D', about: 'mixer, loudness and repairs' },
};
const inSpace = (name) => layout.name === name;
const isSpace = (name) => Object.hasOwn(SPACES, name);

// Goes into a space, from another one too, or back to editing.
function toggleSpace(name) {
  const { tree, spaces } = layout;
  const left = dockCopy(tree);
  if (isSpace(layout.name)) spaces[layout.name] = left;
  else layout.aside = { tree: left, name: layout.name };
  if (!inSpace(name)) {
    if (spaces[name]) changeLayout(spaces[name], name);
    else useLayout(name);
  } else if (layout.aside) changeLayout(layout.aside.tree, layout.aside.name);
  else useLayout('Edit');
}

// ---------- The ways in and out ----------

const spaceDoors = () => Object.values(SPACES).map(({ door }) => $(door));

// Puts them in a group's row of tabs: the ways into the spaces beside Adjust, and in a
// space the way back out.
function placeSpaceDoors(node, strip) {
  const here = isSpace(layout.name);
  if (!node.tabs.includes(here ? SPACES[layout.name].back : 'fx')) return;
  for (const name of here ? [layout.name] : Object.keys(SPACES)) {
    const { door, key, about } = SPACES[name];
    const b = $(door);
    b.textContent = here ? '‹ Back to editing' : name;
    b.title = here ? `Leave the ${name} space (${key})` : `The ${name} space: ${about} (${key})`;
    strip.append(b);
  }
}
