'use strict';
// Drawing a box on empty space with the Select tool picks every clip it
// touches (Shift or Ctrl adds them to what was already picked). A plain click
// on empty space still lets go of the selection and moves the playhead there.

const selectBox = document.createElement('div');
selectBox.className = 'tl-box';

// Where the box started, in the timeline's own coordinates (so it keeps up if
// the timeline scrolls), and what was selected before it.
function startBox(e, adding) {
  const r = contentEl.getBoundingClientRect();
  return { kind: 'box', x0: e.clientX - r.left, y0: e.clientY - r.top, before: adding ? [...tl.selected] : [] };
}

function dragBox(d, e) {
  const r = contentEl.getBoundingClientRect();
  const x1 = e.clientX - r.left;
  const y1 = e.clientY - r.top;
  const box = {
    left: Math.min(d.x0, x1),
    right: Math.max(d.x0, x1),
    top: Math.min(d.y0, y1),
    bottom: Math.max(d.y0, y1),
  };
  Object.assign(selectBox.style, {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.right - box.left}px`,
    height: `${box.bottom - box.top}px`,
  });
  if (selectBox.parentNode !== contentEl) contentEl.append(selectBox);
  const hit = clipsInBox(box, r);
  tl.selected = new Set([...d.before, ...withLinked(hit).map((c) => c.id)]);
  renderClips();
}

// The clips whose rectangle on screen overlaps the box (both relative to the timeline).
function clipsInBox(box, r) {
  const hit = [];
  for (const el of lanesEl.querySelectorAll('.tl-clip')) {
    const c = el.getBoundingClientRect();
    const [left, right, top, bottom] = [c.left - r.left, c.right - r.left, c.top - r.top, c.bottom - r.top];
    if (left < box.right && right > box.left && top < box.bottom && bottom > box.top) {
      const clip = clipById(+el.dataset.id);
      if (unlocked(clip)) hit.push(clip);
    }
  }
  return hit;
}

function endBox() {
  selectBox.remove();
  renderTimeline();
  renderEffects();
}
