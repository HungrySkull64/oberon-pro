'use strict';
// Files dragged in from the computer go into the media bin (media/bin-drag.js)
// and, unless they were dropped on the bin itself, onto the timeline too:
// where they were dropped if that was on a track, otherwise at the end.

const PROBE_WAIT_MS = 20000; // give up placing a file that takes longer to open

window.addEventListener('drop', (e) => {
  if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
  if (e.target.closest && e.target.closest('#bin')) return; // just filing it away
  const paths = [...e.dataTransfer.files].map((f) => wc.pathForFile(f)).filter(Boolean);
  const onTrack = lanesEl.contains(e.target) ? { x: e.clientX, y: e.clientY } : null;
  // The bin adds the files after this; then wait for each to be opened.
  setTimeout(() => placeDropped(paths, onTrack));
});

async function placeDropped(paths, onTrack) {
  let at = onTrack ? snapFrame(timeAtX(onTrack.x)) : null;
  const lane = onTrack ? laneAt(onTrack.y) : null;
  for (const p of paths) {
    const m = await openedMedia(p);
    if (!m) continue;
    if (at === null) {
      appendToTimeline(m);
      continue;
    }
    const c = addClip(m, lane, at);
    if (c) at = clipEnd(c);
  }
  if (at !== null) programSeek(at);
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
