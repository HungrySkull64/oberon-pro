'use strict';
// Files dragged in from the computer go into the media bin (media/bin-drag.js)
// and, unless they were dropped on the bin itself, onto the timeline too:
// where they were dropped if that was on a track, otherwise at the end. While
// they are dragged over the tracks, a ghost shows where they will land (see
// dropped-files.js for the guess, bin-drop.js for the ghost).

const PROBE_WAIT_MS = 20000; // give up placing a file that takes longer to open

// The kinds of file being dragged, as far as the computer says before the drop.
const draggedFiles = (dt) => [...dt.items].filter((i) => i.kind === 'file').map((i) => draggedKind(i.type));

// Where files of these kinds land for a pointer at (x, y): on the track under
// it, starting where it points, snapped to clip edges, the playhead and marks.
function fileDropTarget(kinds, x, y) {
  const track = dropTrackFor(kinds[0] || 'video', laneAt(y));
  const h = snapHit(Math.max(0, timeAtX(x)), snapPoints(new Set()));
  return { track, start: snapFrame(h.t), line: h.hit ? h.t : null };
}

function showFileGhost(kinds, e) {
  const d = fileDropTarget(kinds, e.clientX, e.clientY);
  const { len, known } = dropGuessLength(kinds.length ? kinds : ['video']);
  const span = { start: d.start, len };
  placeGhost(ghost, span, d.track, kinds.length ? dropLabel(kinds) : '', false);
  ghost.classList.toggle('guess', !known);
  const withSound = kinds[0] === 'video' && trackKind(d.track) === 'video';
  const soundTrack = withSound ? soundTrackFor(d.track) : null;
  if (soundTrack) {
    placeGhost(soundGhost, span, soundTrack, '', false);
    soundGhost.classList.toggle('guess', !known);
  } else soundGhost.remove();
  showSnap(d.line);
  for (const l of lanesEl.children)
    l.classList.toggle('drop', l.dataset.track === d.track || l.dataset.track === soundTrack);
}

lanesEl.addEventListener('dragover', (e) => {
  if (e.dataTransfer.types.includes('Files')) showFileGhost(draggedFiles(e.dataTransfer), e);
});
lanesEl.addEventListener('dragleave', (e) => {
  if (e.dataTransfer.types.includes('Files') && !lanesEl.contains(e.relatedTarget)) hideGhost();
});

window.addEventListener('drop', (e) => {
  if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
  hideGhost();
  if (e.target.closest && e.target.closest('#bin')) return; // just filing it away
  const paths = [...e.dataTransfer.files].map((f) => wc.pathForFile(f)).filter(Boolean);
  const onTrack = lanesEl.contains(e.target) ? { x: e.clientX, y: e.clientY } : null;
  // The bin adds the files after this; then wait for each to be opened.
  setTimeout(() => placeDropped(paths, onTrack));
});

// Puts opened files back to back where the ghost showed them, or at the end
// of their tracks when they weren't dropped on a track.
async function placeDropped(paths, onTrack) {
  const found = [];
  for (const p of paths) {
    const m = await openedMedia(p);
    if (m) found.push(m);
  }
  if (!found.length) return;
  if (!onTrack) {
    for (const m of found) appendToTimeline(m);
    return;
  }
  const d = fileDropTarget(
    found.map((m) => m.kind),
    onTrack.x,
    onTrack.y,
  );
  let at = d.start;
  for (const m of found) {
    const c = addClip(m, d.track, at);
    if (c) at = clipEnd(c);
  }
  programSeek(at);
}

// The media item for a path once it has been opened, or null if it couldn't be.
async function openedMedia(path) {
  const started = Date.now();
  for (;;) {
    const m = media.find((x) => x.path === path);
    if (m && m.info) return m;
    if ((m && m.error) || Date.now() - started > PROBE_WAIT_MS) return null;
    await new Promise((r) => setTimeout(r, 100));
  }
}
