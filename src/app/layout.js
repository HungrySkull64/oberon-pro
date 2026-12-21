'use strict';
// The window's panels: drag a tab to move a panel, drag a border to resize,
// double-click a tab to fill the window with it. The arrangement is kept
// between launches. The layout itself is plain data (see dock.js).

const PANELS = {
  viewer: { title: 'Preview', el: $('viewer'), extra: $('viewer-tabs'), fixed: true },
  timeline: { title: 'Timeline', el: $('timeline'), extra: $('tl-bar'), fixed: true },
  media: { title: 'Media', el: $('bin'), extra: $('bin-tools') },
  effects: { title: 'Effects', el: $('effects') },
  fx: { title: 'Adjust', el: $('adjust') },
};
const FIXED_PANELS = Object.keys(PANELS).filter((p) => PANELS[p].fixed);
const LAYOUT_KEY = 'wavecut.layout';
const MIN_PANEL = { row: 150, col: 90 }; // px a panel can't be squeezed below

const checkLayout = (t) => dockCheck(t, Object.keys(PANELS), FIXED_PANELS);
const layout = { tree: DOCK_LAYOUTS.Edit(), name: 'Edit', saved: {}, full: null };

function loadLayout() {
  try {
    const s = JSON.parse(localStorage.getItem(LAYOUT_KEY)) || {};
    for (const [name, t] of Object.entries(s.saved || {})) { const ok = checkLayout(t); if (ok) layout.saved[name] = ok; }
    const tree = checkLayout(s.tree);
    if (tree) { layout.tree = tree; layout.name = String(s.name || ''); }
  } catch { /* nothing saved yet, or unreadable: start with Edit */ }
}
function saveLayout() {
  localStorage.setItem(LAYOUT_KEY, JSON.stringify({ tree: layout.tree, name: layout.name, saved: layout.saved }));
}

// The timeline and viewer redraw themselves on the window's resize event.
let resizeQueued = false;
function panelsResized() {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => { resizeQueued = false; window.dispatchEvent(new Event('resize')); });
}

// ---------- Drawing ----------

const dockEl = $('dock');

function renderLayout() {
  // Moving an element in the page resets its scrolling, so note it first.
  const scrolled = [...dockEl.querySelectorAll('*')].filter((e) => e.scrollLeft || e.scrollTop).map((e) => [e, e.scrollLeft, e.scrollTop]);
  const shown = layout.full ? { tabs: [layout.full], active: layout.full } : layout.tree;
  // Everything stays in the page, parked out of sight, so other scripts can
  // still find elements of panels that aren't showing.
  for (const p of Object.values(PANELS)) $('parked').append(p.el, ...(p.extra ? [p.extra] : []));
  dockEl.replaceChildren(drawNode(shown));
  for (const [e, x, y] of scrolled) if (dockEl.contains(e)) { e.scrollLeft = x; e.scrollTop = y; }
  panelsResized();
}

function drawNode(node) {
  const el = document.createElement('div');
  if (node.tabs) return drawGroup(node, el);
  el.className = `dock-split ${node.split}`;
  node.kids.forEach((k, i) => {
    if (i) el.append(drawBorder(node, i, el));
    const kid = drawNode(k);
    kid.style.flexGrow = node.sizes[i];
    el.append(kid);
  });
  return el;
}

function drawGroup(node, el) {
  el.className = 'dock-group';
  el.dataset.panel = node.active;
  const strip = document.createElement('div');
  strip.className = 'dock-tabs';
  for (const id of node.tabs) {
    const b = document.createElement('button');
    b.className = `dock-tab${id === node.active ? ' active' : ''}`;
    b.textContent = PANELS[id].title;
    b.title = 'Drag to move · double-click to fill the window · right-click for more';
    b.addEventListener('pointerdown', (e) => startTabDrag(e, id, b));
    b.addEventListener('dblclick', () => fillWindow(id));
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); panelMenu(e, id); });
    strip.append(b);
  }
  const p = PANELS[node.active];
  if (p.extra) strip.append(p.extra);
  el.append(strip, p.el);
  return el;
}

// The border between two parts of a split: drag to resize them.
function drawBorder(node, i, splitEl) {
  const b = document.createElement('div');
  b.className = `dock-border ${node.split}`;
  const pos = (e) => (node.split === 'row' ? e.clientX : e.clientY);
  let from = null;
  b.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    b.setPointerCapture(e.pointerId);
    from = { at: pos(e), a: node.sizes[i - 1], b: node.sizes[i] };
  });
  b.addEventListener('pointermove', (e) => {
    if (!from) return;
    const space = node.split === 'row' ? splitEl.clientWidth : splitEl.clientHeight;
    const both = from.a + from.b;
    const min = Math.min(MIN_PANEL[node.split] / space, both / 2);
    const a = Math.max(min, Math.min(both - min, from.a + (pos(e) - from.at) / space));
    node.sizes[i - 1] = a;
    node.sizes[i] = both - a;
    b.previousElementSibling.style.flexGrow = a;
    b.nextElementSibling.style.flexGrow = both - a;
    panelsResized();
  });
  const done = () => { if (from) { from = null; saveLayout(); } };
  b.addEventListener('pointerup', done);
  b.addEventListener('pointercancel', done);
  return b;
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
  if (dockFind(layout.tree, id)) changeLayout(dockRemove(layout.tree, id)); else showPanel(id);
}

function fillWindow(id) {
  layout.full = layout.full === id ? null : id;
  renderLayout();
}
let panelUnderMouse = 'viewer';
dockEl.addEventListener('pointerover', (e) => { const g = e.target.closest('.dock-group'); if (g) panelUnderMouse = g.dataset.panel; });

function panelMenu(e, id) {
  openMenu(e.clientX, e.clientY, [
    { label: layout.full === id ? 'Back to all panels' : 'Fill the window', action: () => fillWindow(id) },
    { label: `Hide ${PANELS[id].title}`, disabled: PANELS[id].fixed, action: () => togglePanel(id) },
  ]);
}

function layoutMenu() {
  const mine = Object.keys(layout.saved);
  const pick = (name) => ({ label: name, checked: layout.name === name, action: () => useLayout(name) });
  const items = [{ heading: 'Layouts' }, ...Object.keys(DOCK_LAYOUTS).map(pick)];
  if (mine.length) items.push({ heading: 'My layouts' }, ...mine.map(pick));
  items.push({ input: 'Save this layout as…', action: (name) => {
    if (DOCK_LAYOUTS[name]) name += ' (mine)';
    layout.saved[name] = dockCopy(layout.tree);
    layout.name = name;
    saveLayout();
  } });
  items.push({ line: true }, { heading: 'Panels' });
  for (const [id, p] of Object.entries(PANELS)) {
    if (!p.fixed) items.push({ label: p.title, checked: !!dockFind(layout.tree, id), action: () => togglePanel(id) });
  }
  items.push({ line: true });
  if (layout.name) items.push({ label: `Reset ${layout.name}`, action: () => useLayout(layout.name) });
  if (layout.saved[layout.name]) {
    items.push({ label: `Delete ${layout.name}`, action: () => { delete layout.saved[layout.name]; useLayout('Edit'); } });
  }
  const r = $('layout-btn').getBoundingClientRect();
  openMenu(r.left, r.bottom + 4, items);
}
$('layout-btn').addEventListener('click', layoutMenu);

// ---------- Dragging tabs ----------

const dropBox = document.createElement('div');
dropBox.className = 'dock-drop';

// Where a dragged tab would land: { target, side, box } or null.
function dropSpot(x, y) {
  const w = dockEl.getBoundingClientRect();
  if (x < w.left || x > w.right || y < w.top || y > w.bottom) return null;
  const part = (r, side, f) => ({
    left: side === 'right' ? r.right - r.width * f : r.left,
    top: side === 'bottom' ? r.bottom - r.height * f : r.top,
    width: side === 'left' || side === 'right' ? r.width * f : r.width,
    height: side === 'top' || side === 'bottom' ? r.height * f : r.height,
  });
  // Right at the window's edge: a full-height or full-width strip.
  const EDGE_PX = 14;
  const outer = x - w.left < EDGE_PX ? 'left' : w.right - x < EDGE_PX ? 'right' : y - w.top < EDGE_PX ? 'top' : w.bottom - y < EDGE_PX ? 'bottom' : null;
  if (outer) return { target: null, side: outer, box: part(w, outer, 0.25) };
  const under = document.elementFromPoint(x, y);
  const g = under && under.closest('.dock-group');
  if (!g) return null;
  const r = g.getBoundingClientRect();
  const fx = (x - r.left) / r.width;
  const fy = (y - r.top) / r.height;
  const near = [['left', fx], ['right', 1 - fx], ['top', fy], ['bottom', 1 - fy]].sort((a, b) => a[1] - b[1])[0];
  const side = near[1] > 0.25 || under.closest('.dock-tabs') ? 'center' : near[0];
  return { target: g.dataset.panel, side, box: part(r, side, side === 'center' ? 1 : 0.5) };
}

function startTabDrag(e, id, tab) {
  if (e.button !== 0) return;
  const x0 = e.clientX;
  const y0 = e.clientY;
  let spot = null;
  let moving = false;
  const move = (ev) => {
    if (!moving && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
    if (layout.full) return;
    if (!moving) { moving = true; tab.classList.add('moving'); document.body.classList.add('dock-moving'); }
    spot = dropSpot(ev.clientX, ev.clientY);
    if (!spot) { dropBox.remove(); return; }
    for (const k of ['left', 'top', 'width', 'height']) dropBox.style[k] = `${spot.box[k]}px`;
    dropBox.textContent = PANELS[id].title;
    document.body.append(dropBox);
  };
  const stop = (drop) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key, true);
    dropBox.remove();
    tab.classList.remove('moving');
    document.body.classList.remove('dock-moving');
    if (drop && moving) { if (spot) changeLayout(dockPlace(layout.tree, id, spot.target, spot.side)); }
    else if (drop && !layout.full && dockFind(layout.tree, id).active !== id) showPanel(id);
  };
  const up = () => stop(true);
  const cancel = () => stop(false);
  const key = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); stop(false); } };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key, true);
}

loadLayout();
renderLayout();
