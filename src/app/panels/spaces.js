'use strict';
// Spaces: layouts of their own for one kind of work, one press away: Color (G) and
// Sound (D). Going in and out keeps every layout as it was left.

const SPACES = { Color: 'color-btn', Sound: 'sound-btn' };
const inSpace = (name) => layout.name === name;

// Goes into a space, from another one too, or back to editing.
function toggleSpace(name) {
  const { tree, spaces } = layout;
  const left = { tree: dockCopy(tree), name: layout.name };
  if (Object.hasOwn(SPACES, layout.name)) spaces[layout.name] = left.tree;
  else layout.aside = left;
  if (!inSpace(name)) {
    if (spaces[name]) changeLayout(spaces[name], name);
    else useLayout(name);
  } else if (layout.aside) changeLayout(layout.aside.tree, layout.aside.name);
  else useLayout('Edit');
}

// The buttons in the top bar.
function showSpaces() {
  for (const [name, id] of Object.entries(SPACES)) showPressed($(id), inSpace(name));
}
