'use strict';
// Dropping clips from the media bin onto the timeline, with a ghost that shows
// where they would land.
const MEDIA_DRAG = 'application/x-wavecut-media';
const BUTT_PX = 48; // a drop this close after a track's last clip joins onto it

// A drop target can't read the dragged data until the drop itself, so note
// which media item is being dragged as soon as the drag starts.
let binDrag = null;

document.addEventListener('dragstart', (e) => {
  const idx = e.dataTransfer && e.dataTransfer.getData(MEDIA_DRAG);
  binDrag = idx ? +idx : null;
});

const ghost = document.createElement('div');
ghost.className = 'tl-ghost';
const soundGhost = document.createElement('div'); // where a video's sound lands

// Where media m would land for a pointer at (clientX, clientY): its left edge
// sits under the pointer, and either edge snaps.
function dropTarget(m, clientX, clientY) {
  const track = trackFor(m, laneAt(clientY));
  const marks = sourceMarksFor(m);
  const a = marks.in ?? 0;
  const len = (marks.out ?? (m.kind === 'image' ? a + STILL_SECONDS : mediaLength(m))) - a;
  const free = Math.max(0, timeAtX(clientX));
  const { start, line } = snapSpan(free, len, snapPoints(new Set())) || buttAgainstLast(track, free);
  return { track, start: snapFrame(start), len, line, marks };
}

// Just past the end of the track's last clip: join it up. Otherwise it stays.
function buttAgainstLast(track, start) {
  const end = trackEnd(track);
  return tl.snap && start > end && xOf(start - end) < BUTT_PX ? { start: end, line: end } : { start, line: null };
}

function showGhost(m, e) {
  const d = dropTarget(m, e.clientX, e.clientY);
  placeGhost(ghost, d, d.track, e.ctrlKey ? `Insert ${m.name}` : m.name, e.ctrlKey);
  const soundTrack = hasPictureAndSound(m) && trackKind(d.track) === 'video' ? soundTrackFor(d.track) : null;
  if (soundTrack) placeGhost(soundGhost, d, soundTrack, m.name, e.ctrlKey);
  else soundGhost.remove();
  showSnap(d.line);
  for (const l of lanesEl.children)
    l.classList.toggle('drop', l.dataset.track === d.track || l.dataset.track === soundTrack);
}

function placeGhost(el, d, track, text, insert) {
  const lane = lanesEl.querySelector(`[data-track="${track}"]`);
  el.className = `tl-ghost ${trackKind(track)}${insert ? ' insert' : ''}`;
  el.textContent = text;
  el.style.left = `${xOf(d.start)}px`;
  el.style.width = `${Math.max(4, xOf(d.len))}px`;
  // Measured on screen, so it sits on its lane whatever is above it.
  el.style.top = `${lane.getBoundingClientRect().top - contentEl.getBoundingClientRect().top + 4}px`;
  el.style.height = `${lane.offsetHeight - 8}px`;
  if (el.parentNode !== contentEl) contentEl.append(el);
}

function hideGhost() {
  ghost.remove();
  soundGhost.remove();
  showSnap(null);
  for (const l of lanesEl.children) l.classList.remove('drop');
}

lanesEl.addEventListener('dragover', (e) => {
  if (!e.dataTransfer.types.includes(MEDIA_DRAG)) return;
  e.preventDefault();
  e.stopPropagation();
  e.dataTransfer.dropEffect = 'copy';
  const m = binDrag !== null ? media[binDrag] : null;
  if (m && m.info) showGhost(m, e);
});

lanesEl.addEventListener('dragleave', (e) => {
  if (!lanesEl.contains(e.relatedTarget)) hideGhost();
});
document.addEventListener('dragend', () => {
  binDrag = null;
  hideGhost();
});

lanesEl.addEventListener('drop', (e) => {
  const idx = e.dataTransfer.getData(MEDIA_DRAG);
  if (idx === '') return;
  e.preventDefault();
  e.stopPropagation();
  hideGhost();
  binDrag = null;
  const m = media[+idx];
  if (m && m.info) dropMedia(m, e.clientX, e.clientY, e.ctrlKey);
});

// Overwrites what's under it; with Ctrl held, inserts instead (everything
// from that point on moves right to make room).
function dropMedia(m, clientX, clientY, insert) {
  setMode('timeline');
  const d = dropTarget(m, clientX, clientY);
  commit();
  if (insert) openGap(d.start, snapFrame(d.len));
  addClip(m, d.track, d.start, d.marks.in, d.marks.out, true);
  setStatusHint(insert ? `Inserted ${m.name}: everything after it moved right` : `Placed ${m.name}`);
}

// Adds a clip to the end of its track (double-click in the bin).
function appendToTimeline(m) {
  if (!m || !m.info || m.missing) return;
  const track = trackFor(m);
  const end = trackEnd(track);
  setMode('timeline');
  const marks = sourceMarksFor(m);
  addClip(m, track, end, marks.in, marks.out);
  programSeek(end);
  followPlayhead();
}
