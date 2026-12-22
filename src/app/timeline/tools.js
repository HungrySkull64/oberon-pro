'use strict';
// The timeline's tools (Select, Cut, Push), the buttons above it, and the ruler.
const TOOLS = {
  select: { key: 'v', label: 'Select', cursor: '' },
  cut: { key: 'c', label: 'Cut', cursor: 'crosshair' },
  push: { key: 'a', label: 'Push', cursor: 'e-resize' },
};

// ---------- Where the mouse is ----------

function laneAt(clientY) {
  for (const lane of lanesEl.children) {
    const r = lane.getBoundingClientRect();
    if (clientY >= r.top && clientY < r.bottom) return lane.dataset.track;
  }
  return null;
}

function timeAtX(clientX) {
  return tOf(clientX - contentEl.getBoundingClientRect().left);
}

function edgeAt(el, clientX) {
  const r = el.getBoundingClientRect();
  if (clientX - r.left < EDGE) return 'in';
  if (r.right - clientX < EDGE) return 'out';
  return null;
}

// ---------- Choosing a tool ----------

const cutLine = document.createElement('div');
cutLine.className = 'tl-razor';

function setTool(name) {
  tl.tool = name;
  cutLine.remove();
  renderTools();
}

// The Cut tool: cuts the clip clicked, or with Shift every clip there.
function cutAt(e) {
  const el = e.target.closest('.tl-clip');
  if (!el) return;
  const t = snapTime(timeAtX(e.clientX), snapPoints(new Set()));
  const hit = (e.shiftKey ? tl.clips : withLinked([clipById(+el.dataset.id)])).filter(
    (c) => unlocked(c) && crosses(c, t),
  );
  if (!hit.length) return;
  commit();
  for (const c of hit) splitClip(c, t);
  timelineChanged();
}

// The Push tool: takes hold of everything from here on, on every track (Shift:
// just this one).
function pushFrom(e) {
  const t = timeAtX(e.clientX);
  const lane = laneAt(e.clientY);
  tl.selected = new Set(
    tl.clips.filter((c) => unlocked(c) && clipEnd(c) > t && (!e.shiftKey || c.track === lane)).map((c) => c.id),
  );
  const [first] = selectedClips().sort((a, b) => a.start - b.start);
  if (first) startMove(first, e, false);
  renderTimeline();
}

// What the mouse would do here: a line where the Cut tool cuts, or a trim or
// grab cursor on a clip.
function hoverCursor(e) {
  const el = e.target.closest('.tl-clip');
  if (tl.tool === 'cut') {
    if (!el) {
      cutLine.remove();
      return;
    }
    cutLine.style.left = `${xOf(snapTime(timeAtX(e.clientX), snapPoints(new Set(), true)))}px`;
    contentEl.append(cutLine);
  } else if (tl.tool === 'select') {
    if (!el) lanesEl.style.cursor = '';
    else lanesEl.style.cursor = edgeAt(el, e.clientX) ? 'ew-resize' : 'grab';
  }
}

lanesEl.addEventListener('pointerleave', () => cutLine.remove());

// ---------- The ruler moves the playhead ----------

// Puts the playhead under the mouse, snapping to edges and markers.
function seekToMouse(e) {
  const h = snapHit(timeAtX(e.clientX), snapPoints(new Set(), true));
  showSnap(h.hit ? h.t : null);
  programSeek(snapFrame(h.t));
}

rulerEl.addEventListener('pointerdown', (e) => {
  setMode('timeline');
  rulerEl.setPointerCapture(e.pointerId);
  if (!grabMark(e)) seekToMouse(e);
});
rulerEl.addEventListener('pointermove', (e) => {
  if (rulerEl.hasPointerCapture(e.pointerId) && !markDrag) seekToMouse(e);
});
rulerEl.addEventListener('pointerup', () => showSnap(null));

// ---------- Buttons ----------

for (const name of Object.keys(TOOLS)) $(`tool-${name}`).addEventListener('click', () => setTool(name));
$('t-undo').addEventListener('click', undo);
$('t-redo').addEventListener('click', redo);
$('t-snap').addEventListener('click', () => toggleSnap());
$('t-link').addEventListener('click', toggleLinkedSelection);
$('t-unlink').addEventListener('click', toggleLink);
$('t-zoom-in').addEventListener('click', () => zoomBy(1.5));
$('t-zoom-out').addEventListener('click', () => zoomBy(1 / 1.5));
$('t-fit').addEventListener('click', zoomFit);
