'use strict';
// The In and Out marks on the timeline: the shaded range (on the ruler and,
// faintly, over the tracks), and their handles, which can be dragged along the
// ruler and snap like clips do. Export can send out just this range.

const rangeShade = document.createElement('div'); // over the tracks
rangeShade.className = 'tl-range-shade';
let markDrag = null; // 'in' or 'out' while a handle is dragged

function renderMarks() {
  if (tl.markIn === null && tl.markOut === null) {
    rangeShade.remove();
    return;
  }
  const a = tl.markIn ?? 0;
  const b = tl.markOut ?? tlDuration();
  const r = make('div', 'tl-range');
  r.style.left = `${xOf(a)}px`;
  r.style.width = `${Math.max(1, xOf(b - a))}px`;
  rulerEl.append(r);
  rangeShade.style.left = r.style.left;
  rangeShade.style.width = r.style.width;
  rangeShade.style.top = `${RULER_H}px`;
  if (rangeShade.parentNode !== contentEl) contentEl.append(rangeShade);
  if (tl.markIn !== null) rulerEl.append(markHandle('in', tl.markIn));
  if (tl.markOut !== null) rulerEl.append(markHandle('out', tl.markOut));
}

function markHandle(side, t) {
  const h = make('div', `tl-mark ${side}`);
  h.style.left = `${xOf(t)}px`;
  h.dataset.side = side;
  h.title = `${side === 'in' ? 'In' : 'Out'} mark: drag to move it`;
  return h;
}

// Takes hold of a handle if the press was on one, and follows the mouse
// anywhere in the window until it is let go. Returns true if it was.
function grabMark(e) {
  const h = e.target.closest('.tl-mark');
  if (!h) return false;
  markDrag = h.dataset.side;
  window.addEventListener('pointermove', dragMark);
  window.addEventListener('pointerup', dropMark, { once: true });
  return true;
}

function dragMark(e) {
  const self = markDrag === 'in' ? tl.markIn : tl.markOut;
  const pts = snapPoints(new Set()).filter((p) => p !== self);
  const h = snapHit(timeAtX(e.clientX), pts);
  showSnap(h.hit ? h.t : null);
  const t = snapFrame(h.t);
  // In stays before Out by at least a frame.
  if (markDrag === 'in') tl.markIn = tl.markOut === null ? t : Math.min(t, tl.markOut - frameDur());
  else tl.markOut = Math.max(t, (tl.markIn ?? 0) + frameDur());
  renderRuler();
  refreshTransport();
}

function dropMark() {
  window.removeEventListener('pointermove', dragMark);
  markDrag = null;
  showSnap(null);
}
