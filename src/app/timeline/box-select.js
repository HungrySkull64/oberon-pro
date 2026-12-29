'use strict';
// Drawing a box on empty space with the Select tool picks every clip it
// touches (Shift or Ctrl adds them to what was already picked). A plain click
// on empty space still lets go of the selection and moves the playhead there.

const CLIP_INSET = 4; // px between a clip and its track's edges (styles/clips.css)
const selectBox = make('div', 'tl-box');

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

// The clips the box overlaps, also those that are out of sight by now. `r`: where the timeline is.
function clipsInBox(box, r) {
  const inLane = [...lanesEl.children].filter((lane) => {
    const top = lane.getBoundingClientRect().top - r.top;
    return top + CLIP_INSET < box.bottom && top + lane.clientHeight - CLIP_INSET > box.top;
  });
  const inBox = (c) => {
    const { left, width } = clipSpan(c);
    return left < box.right && left + width > box.left && unlocked(c);
  };
  return inLane.flatMap((lane) => tl.clips.filter((c) => c.track === lane.dataset.track && inBox(c)));
}

function endBox() {
  selectBox.remove();
  selectionChanged();
}
