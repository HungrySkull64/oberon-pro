'use strict';
// Dropping an effect or transition from the Effects panel onto a clip, or onto
// the Adjust panel for the clip it shows.

// Lights up the clip under the mouse, or just the end a transition would go on.
let marked = null;
function markDrop(el, end) {
  if (marked) marked.classList.remove('fx-drop', 'fx-drop-tin', 'fx-drop-tout');
  marked = el;
  if (el) el.classList.add(end ? `fx-drop-${end}` : 'fx-drop');
}
function dropEnd(el, e) {
  if (draggedFx.kind !== 'transition') return undefined;
  const r = el.getBoundingClientRect();
  return e.clientX < r.left + r.width / 2 ? 'tin' : 'tout';
}
lanesEl.addEventListener('dragover', (e) => {
  if (!draggedFx) return;
  const el = e.target.closest('.tl-clip');
  const c = el && fxTarget(clipById(+el.dataset.id), draggedFx);
  const no = c && fxRefusal(c, draggedFx);
  if (no) setStatusHint(no);
  if (!el || no) {
    markDrop(null);
    return;
  }
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  markDrop(lanesEl.querySelector(`.tl-clip[data-id="${c.id}"]`), dropEnd(el, e));
});
lanesEl.addEventListener('dragleave', (e) => {
  if (draggedFx && !lanesEl.contains(e.relatedTarget)) markDrop(null);
});
lanesEl.addEventListener('drop', (e) => {
  const el = draggedFx && e.target.closest('.tl-clip');
  if (!el) return;
  e.preventDefault();
  const c = clipById(+el.dataset.id);
  const end = dropEnd(el, e);
  markDrop(null);
  setMode('timeline');
  const clips = withLinked([fxTarget(c, draggedFx)]);
  tl.selected = new Set(clips.map((x) => x.id));
  if (draggedFx.sound) addSoundTransition(draggedFx, [], clips, end);
  else putOnClips(clips, draggedFx, end);
});
$('fx-body').addEventListener('dragover', (e) => {
  if (draggedFx && (adjusting().length || pickedTransitions().length)) e.preventDefault();
});
$('fx-body').addEventListener('drop', (e) => {
  if (!draggedFx || !(adjusting().length || pickedTransitions().length)) return;
  e.preventDefault();
  addFx(draggedFx, pickedStrip() ? undefined : adjustedClips());
});
