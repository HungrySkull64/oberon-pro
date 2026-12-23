'use strict';
// Finds controls without a name for screen readers.

const CONTROLS = new Set(['button', 'checkbox', 'combobox', 'menuitem', 'menuitemcheckbox', 'radio', 'slider']);
for (const role of ['spinbutton', 'textbox', 'ColorWell']) CONTROLS.add(role);

// The controls on screen that a screen reader could only call by a sign, or not at
// all. Asks the browser itself, as it hands these names to screen readers.
async function namelessControls(page) {
  const asked = await page.context().newCDPSession(page);
  const { nodes } = await asked.send('Accessibility.getFullAXTree');
  const nameless = nodes.filter(
    (n) => !n.ignored && CONTROLS.has(n.role?.value) && !/\p{L}{2}|\d/u.test(n.name?.value || ''),
  );
  const describe = async (n) => {
    const { node } = await asked.send('DOM.describeNode', { backendNodeId: n.backendDOMNodeId });
    return `${n.role.value} "${n.name?.value || ''}" ${node.localName} ${node.attributes.join(' ')}`;
  };
  const found = await Promise.all(nameless.map(describe));
  await asked.detach();
  return found;
}

module.exports = { namelessControls };
