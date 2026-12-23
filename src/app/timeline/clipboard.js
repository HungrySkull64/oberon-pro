'use strict';
// Copy, cut and paste clips (at the playhead, overwriting), or only their effects.
let clipboard = [];
let copiedFrom = null; // the sequence they were in

function copySelected() {
  const sel = selectedClips();
  if (!sel.length) return;
  const first = Math.min(...sel.map((c) => c.start));
  copiedFrom = stage.now;
  clipboard = sel.map((c) => ({ ...c, start: c.start - first }));
  setStatusHint(`Copied ${sel.length} clip${sel.length > 1 ? 's' : ''}`);
}

function cutSelected() {
  copySelected();
  deleteSelected(false);
}

// The track a copied clip goes back on: its own, or if that was removed since,
// the first of its kind.
const pasteTrack = (c) => (trackById(c.track) ? c.track : baseTrack(c.track[0] === 'V' ? 'video' : 'audio'));

function paste() {
  if (!clipboard.length) return;
  const clips = clipboard.map((c) => ({ ...c, track: pasteTrack(c) })).filter(unlocked);
  if (!clips.length) {
    setStatusHint('The track these clips go on is locked');
    return;
  }
  commit();
  const t = snapFrame(tl.playhead);
  const added = [];
  const links = new Map(); // another sequence has its own numbers for linked pairs
  for (const c of clips) {
    const n = { ...c, id: tl.nextId++, start: snapFrame(t + c.start) };
    if (n.link && copiedFrom !== stage.now) {
      if (!links.has(n.link)) links.set(n.link, tl.nextLink++);
      n.link = links.get(n.link);
    }
    clearRange(n.track, n.start, clipEnd(n));
    tl.clips.push(n);
    added.push(n.id);
  }
  tl.selected = new Set(added);
  timelineChanged();
  programSeek(t + Math.max(...clips.map((c) => clipEnd(c))));
}

function pasteAttributes() {
  if (!clipboard.length || !tl.selected.size) return;
  commit();
  const first = clipboard[0];
  const from = first.link ? clipboard.filter((c) => c.link === first.link) : [first];
  for (const c of selectedClips()) {
    c.effects = pastedEffects(c, from);
    watchPasted(c, from);
  }
  timelineChanged();
}
