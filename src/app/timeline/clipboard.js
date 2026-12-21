'use strict';
// Copy, cut and paste clips, or only their effects.
// Copy, paste at the playhead (overwrite), paste attributes.
let clipboard = [];

function copySelected() {
  const sel = selectedClips();
  if (!sel.length) return;
  const first = Math.min(...sel.map((c) => c.start));
  clipboard = sel.map((c) => ({ ...c, start: c.start - first }));
  setStatusHint(`Copied ${sel.length} clip${sel.length > 1 ? 's' : ''}`);
}

function cutSelected() {
  copySelected();
  deleteSelected(false);
}

function paste() {
  if (!clipboard.length) return;
  commit();
  const t = snapFrame(tl.playhead);
  const added = [];
  for (const c of clipboard) {
    const n = { ...c, id: tl.nextId++, start: snapFrame(t + c.start) };
    clearRange(n.track, n.start, clipEnd(n));
    tl.clips.push(n);
    added.push(n.id);
  }
  tl.selected = new Set(added);
  timelineChanged();
  programSeek(t + Math.max(...clipboard.map((c) => c.start + clipLen(c))));
}

function pasteAttributes() {
  if (!clipboard.length || !tl.selected.size) return;
  commit();
  const first = clipboard[0];
  const from = first.link ? clipboard.filter((c) => c.link === first.link) : [first];
  for (const c of selectedClips()) c.effects = pastedEffects(c, from);
  timelineChanged();
}
