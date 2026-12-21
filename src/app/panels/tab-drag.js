'use strict';
// Dragging a panel's tab to a new place in the window, with a box that shows
// where it would land. Loaded last of the panel scripts, so it also draws the
// layout for the first time.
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
  const outer =
    x - w.left < EDGE_PX
      ? 'left'
      : w.right - x < EDGE_PX
        ? 'right'
        : y - w.top < EDGE_PX
          ? 'top'
          : w.bottom - y < EDGE_PX
            ? 'bottom'
            : null;
  if (outer) return { target: null, side: outer, box: part(w, outer, 0.25) };
  const under = document.elementFromPoint(x, y);
  const g = under && under.closest('.dock-group');
  if (!g) return null;
  const r = g.getBoundingClientRect();
  const fx = (x - r.left) / r.width;
  const fy = (y - r.top) / r.height;
  const near = [
    ['left', fx],
    ['right', 1 - fx],
    ['top', fy],
    ['bottom', 1 - fy],
  ].sort((a, b) => a[1] - b[1])[0];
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
    if (!moving) {
      moving = true;
      tab.classList.add('moving');
      document.body.classList.add('dock-moving');
    }
    spot = dropSpot(ev.clientX, ev.clientY);
    if (!spot) {
      dropBox.remove();
      return;
    }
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
    if (drop && moving) {
      if (spot) changeLayout(dockPlace(layout.tree, id, spot.target, spot.side));
    } else if (drop && !layout.full && dockFind(layout.tree, id).active !== id) showPanel(id);
  };
  const up = () => stop(true);
  const cancel = () => stop(false);
  const key = (ev) => {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      stop(false);
    }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key, true);
}

loadLayout();
renderLayout();
