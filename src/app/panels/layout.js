'use strict';
// The window's panels and the layout they are in now: showing, hiding, choosing
// a layout, and keeping it between launches. The layout itself is plain data
// (dock.js); layout-view.js draws it and tab-drag.js moves panels by their tabs.
const PANELS = {
  viewer: { title: 'Preview', el: $('viewer'), extra: $('viewer-tabs'), fixed: true },
  timeline: { title: 'Timeline', el: $('timeline'), extra: $('tl-bar'), fixed: true },
  sound: { title: 'Sound', el: $('sound') },
  media: { title: 'Media', el: $('bin'), extra: $('bin-tools') },
  effects: { title: 'Effects', el: $('effects') },
  fx: { title: 'Adjust', el: $('adjust') },
  grade: { title: 'Color', el: $('grade') },
  looks: { title: 'Looks', el: $('looks') },
  scopes: { title: 'Scopes', el: $('scopes') },
  captions: { title: 'Captions', el: $('captions') },
};

for (const { el, title } of Object.values(PANELS)) sayAs(el, title);

const FIXED_PANELS = Object.keys(PANELS).filter((p) => PANELS[p].fixed);
const LAYOUT_KEY = 'wavecut.layout';

const checkLayout = (t) => dockCheck(t, Object.keys(PANELS), FIXED_PANELS);
// `aside`: { tree, name } to go back to from the Color space (color/space.js), or into it.
const layout = { tree: DOCK_LAYOUTS.Edit(), name: 'Edit', saved: {}, full: null, aside: null };

function loadLayout() {
  try {
    const s = JSON.parse(localStorage.getItem(LAYOUT_KEY)) || {};
    for (const [name, t] of Object.entries(s.saved || {})) {
      const ok = checkLayout(t);
      if (ok) layout.saved[name] = ok;
    }
    const tree = checkLayout(s.tree);
    if (tree) {
      layout.name = String(s.name || '');
      layout.tree = s.version === DOCK_VERSION ? tree : dockRenew(tree, layout.name);
    }
    const aside = s.aside && checkLayout(s.aside.tree);
    if (aside) layout.aside = { tree: aside, name: String(s.aside.name || '') };
  } catch {
    /* nothing saved yet, or unreadable: start with Edit */
  }
}

function saveLayout() {
  const { tree, name, saved, aside } = layout;
  localStorage.setItem(LAYOUT_KEY, JSON.stringify({ version: DOCK_VERSION, tree, name, saved, aside }));
}

// ---------- Changing the layout ----------

function changeLayout(tree, name = layout.name) {
  layout.tree = tree;
  layout.name = name;
  layout.full = null;
  saveLayout();
  renderLayout();
}

function useLayout(name) {
  const t = layout.saved[name] ? dockCopy(layout.saved[name]) : DOCK_LAYOUTS[name] && DOCK_LAYOUTS[name]();
  if (t) changeLayout(t, name);
}

// Shows a panel, putting it back if it was hidden.
function showPanel(id) {
  if (layout.full && layout.full !== id) layout.full = null;
  const t = dockRestore(layout.tree, id);
  dockFind(t, id).active = id;
  layout.tree = t;
  saveLayout();
  renderLayout();
}

// Brings a panel's tab forward, but leaves it alone if the user has hidden it.
function revealPanel(id) {
  const g = dockFind(layout.tree, id);
  if (!g || g.active === id || layout.full) return;
  g.active = id;
  saveLayout();
  renderLayout();
}

function togglePanel(id) {
  if (dockFind(layout.tree, id)) changeLayout(dockRemove(layout.tree, id));
  else showPanel(id);
}

function fillWindow(id) {
  layout.full = layout.full === id ? null : id;
  renderLayout();
}

// ---------- Menus ----------

// A small drawing of a layout, with the preview and the timeline picked out.
function layoutPicture(tree) {
  const draw = (node) => {
    const el = make('i');
    if (node.tabs) el.className = FIXED_PANELS.find((p) => node.tabs.includes(p)) || '';
    else {
      el.className = node.split;
      node.kids.forEach((k, i) => {
        const kid = draw(k);
        kid.style.flexGrow = node.sizes[i];
        el.append(kid);
      });
    }
    return el;
  };
  const el = draw(tree);
  el.classList.add('layout-picture');
  return el;
}

function panelMenu(e, id) {
  openMenu(e.clientX, e.clientY, [
    { label: layout.full === id ? 'Back to all panels' : 'Fill the window', action: () => fillWindow(id) },
    { label: `Hide ${PANELS[id].title}`, disabled: PANELS[id].fixed, action: () => togglePanel(id) },
  ]);
}

function layoutMenu() {
  const mine = Object.keys(layout.saved);
  const pick = (name) => ({
    label: name,
    checked: layout.name === name,
    title: LAYOUT_ABOUT[name],
    picture: layoutPicture(layout.saved[name] || DOCK_LAYOUTS[name]()),
    action: () => useLayout(name),
  });
  const items = [{ heading: 'Layouts' }, ...Object.keys(DOCK_LAYOUTS).map(pick)];
  if (mine.length) items.push({ heading: 'My layouts' }, ...mine.map(pick));
  items.push({
    input: 'Save this layout as…',
    action: (name) => {
      if (DOCK_LAYOUTS[name]) name += ' (mine)';
      layout.saved[name] = dockCopy(layout.tree);
      layout.name = name;
      saveLayout();
    },
  });
  items.push({ line: true }, { heading: 'Panels' });
  for (const [id, p] of Object.entries(PANELS)) {
    if (!p.fixed) items.push({ label: p.title, checked: !!dockFind(layout.tree, id), action: () => togglePanel(id) });
  }
  items.push({ line: true });
  if (layout.name) items.push({ label: `Reset ${layout.name}`, action: () => useLayout(layout.name) });
  if (layout.saved[layout.name]) {
    items.push({
      label: `Delete ${layout.name}`,
      action: () => {
        delete layout.saved[layout.name];
        useLayout('Edit');
      },
    });
  }
  const r = $('layout-btn').getBoundingClientRect();
  openMenu(r.left, r.bottom + 4, items);
}

$('layout-btn').addEventListener('click', layoutMenu);
