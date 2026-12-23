'use strict';
// Draws the layout: splits, tabbed groups, and the borders you drag to resize.
const MIN_PANEL = { row: 150, col: 90 }; // px a panel can't be squeezed below
const dockEl = $('dock');

// The timeline and viewer redraw themselves on the window's resize event.
let resizeQueued = false;

function panelsResized() {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => {
    resizeQueued = false;
    window.dispatchEvent(new Event('resize'));
  });
}

function renderLayout() {
  // Moving an element in the page resets its scrolling, so note it first.
  const scrolled = [...dockEl.querySelectorAll('*')]
    .filter((e) => e.scrollLeft || e.scrollTop)
    .map((e) => [e, e.scrollLeft, e.scrollTop]);
  const shown = layout.full ? { tabs: [layout.full], active: layout.full } : layout.tree;
  // Everything stays in the page, parked out of sight, so other scripts can
  // still find elements of panels that aren't showing.
  for (const p of Object.values(PANELS)) $('parked').append(p.el, ...(p.extra ? [p.extra] : []));
  $('parked').append(colorDoor);
  dockEl.replaceChildren(drawNode(shown));
  for (const [e, x, y] of scrolled)
    if (dockEl.contains(e)) {
      e.scrollLeft = x;
      e.scrollTop = y;
    }
  panelsResized();
}

function drawNode(node) {
  const el = make('div');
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

// The way into the Color space, like a tab beside Adjust, and from the Color panel's tab
// the way back out (color/space.js).
const colorDoor = $('color-btn');
function placeColorDoor(node, strip) {
  const inside = layout.name === 'Color';
  if (!node.tabs.includes(inside ? 'grade' : 'fx')) return;
  colorDoor.textContent = inside ? '‹ Back to editing' : 'Color';
  colorDoor.title = inside ? 'Leave the Color space (G)' : 'The Color space: everything for grading (G)';
  strip.append(colorDoor);
}

function drawGroup(node, el) {
  el.className = 'dock-group';
  el.dataset.panel = node.active;
  const strip = make('div', 'dock-tabs');
  for (const id of node.tabs) {
    const b = make('button', `dock-tab${id === node.active ? ' active' : ''}`, PANELS[id].title);
    if (id === node.active) b.setAttribute('aria-current', true);
    b.title = 'Drag to move · double-click to fill the window · right-click for more';
    b.addEventListener('pointerdown', (e) => startTabDrag(e, id, b));
    b.addEventListener('dblclick', () => fillWindow(id));
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      panelMenu(e, id);
    });
    strip.append(b);
  }
  placeColorDoor(node, strip);
  const p = PANELS[node.active];
  if (p.extra) strip.append(p.extra);
  el.append(strip, p.el);
  return el;
}

// The border between two parts of a split: drag to resize them.
function drawBorder(node, i, splitEl) {
  const b = make('div', `dock-border ${node.split}`);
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
  const done = () => {
    if (from) {
      from = null;
      saveLayout();
    }
  };
  b.addEventListener('pointerup', done);
  b.addEventListener('pointercancel', done);
  return b;
}

// The panel under the mouse, for the key that fills the window with it.
let panelUnderMouse = 'viewer';
dockEl.addEventListener('pointerover', (e) => {
  const g = e.target.closest('.dock-group');
  if (g) panelUnderMouse = g.dataset.panel;
});
