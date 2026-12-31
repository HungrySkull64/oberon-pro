'use strict';
// Dropping clips from the media bin onto the timeline, with a ghost that shows
// where they would land.
const MEDIA_DRAG = 'application/x-oberon-media';
const BUTT_PX = 48; // a drop this close after a track's last clip joins onto it

// A drop target can't read the dragged data until the drop itself, so note
// which media item is being dragged as soon as the drag starts.
let binDrag = null;

document.addEventListener('dragstart', (e) => {
  const idx = e.dataTransfer && e.dataTransfer.getData(MEDIA_DRAG);
  binDrag = idx ? +idx : null;
});

const ghost = make('div', 'tl-ghost');
const soundGhost = make('div'); // where a video's sound lands

// Where media m would land for a pointer at (clientX, clientY): its left edge
// sits under the pointer, and either edge snaps.
function dropTarget(m, clientX, clientY) {
  const track = trackFor(m, trackUnder(clientY, tracksTaking(m), true));
  const marks = sourceMarksFor(m);
  const { from, to } = markedPart(m);
  const len = to - from;
  const free = Math.max(0, timeAtX(clientX));
  const { start, line } = snapSpan(free, len, snapPoints(new Set())) || buttAgainstLast(track, free);
  return { track, start: snapFrame(start), len, line, marks };
}

// The kinds of track media can go on (trackFor).
const tracksTaking = (m) => (m.kind === 'audio' ? ['audio'] : hasPictureAndSound(m) ? ['video', 'audio'] : ['video']);

// Just past the end of the track's last clip: join it up. Otherwise it stays.
function buttAgainstLast(track, start) {
  const end = trackEnd(track);
  return tl.snap && start > end && xOf(start - end) < BUTT_PX ? { start: end, line: end } : { start, line: null };
}

function showGhost(m, e) {
  const { track, start, len, line } = dropTarget(m, e.clientX, e.clientY);
  const label = e.ctrlKey ? `Insert ${m.name}` : m.name;
  showLanding({
    track,
    start,
    len,
    line,
    label,
    soundLabel: m.name,
    withSound: hasPictureAndSound(m),
    insert: e.ctrlKey,
  });
}

// Shows where a drop lands, on its track and, if it brings its own sound, on the
// sound's. Also used for files from the computer (file-drop.js).
function showLanding(d) {
  placeGhost(ghost, d, d.track, d.label);
  const soundTrack = d.withSound && trackKind(d.track) === 'video' ? soundTrackFor(d.track) : null;
  if (soundTrack) placeGhost(soundGhost, d, soundTrack, d.soundLabel);
  else soundGhost.remove();
  showSnap(d.line);
  for (const l of lanesEl.children)
    l.classList.toggle('drop', l.dataset.track === d.track || l.dataset.track === soundTrack);
}

// `insert`: what follows moves out of the way. `guess`: the length isn't known yet.
function placeGhost(el, { start, len, insert, guess }, track, text) {
  const lane = lanesEl.querySelector(`[data-track="${track}"]`);
  if (lane.hidden) {
    el.remove();
    return;
  }
  el.className = `tl-ghost ${trackKind(track)}${insert ? ' insert' : ''}${guess ? ' guess' : ''}`;
  el.textContent = text;
  el.style.left = `${xOf(start)}px`;
  el.style.width = `${Math.max(4, xOf(len))}px`;
  // Measured on screen, so it sits on its lane whatever is above it.
  el.style.top = `${lane.getBoundingClientRect().top - contentEl.getBoundingClientRect().top + 4}px`;
  el.style.height = `${lane.offsetHeight - 8}px`;
  if (el.parentNode !== contentEl) contentEl.append(el);
}

// `settle`: what was dragged is gone or in place, so new tracks it didn't use go again.
function hideGhost(settle = true) {
  ghost.remove();
  soundGhost.remove();
  showSnap(null);
  for (const l of lanesEl.children) l.classList.remove('drop');
  if (settle) settleTracks();
}

contentEl.addEventListener('dragover', (e) => {
  if (!e.dataTransfer.types.includes(MEDIA_DRAG)) return;
  e.preventDefault();
  e.stopPropagation();
  e.dataTransfer.dropEffect = 'copy';
  const m = binDrag !== null ? binItems()[binDrag] : null;
  if (m && m.info && !placingTrouble(m)) showGhost(m, e);
});

contentEl.addEventListener('dragleave', (e) => {
  if (!contentEl.contains(e.relatedTarget)) hideGhost();
});
document.addEventListener('dragend', () => {
  binDrag = null;
  hideGhost();
});

contentEl.addEventListener('drop', (e) => {
  const idx = e.dataTransfer.getData(MEDIA_DRAG);
  if (idx === '') return;
  e.preventDefault();
  e.stopPropagation();
  hideGhost(false);
  binDrag = null;
  const m = binItems()[+idx];
  if (m && m.info) dropMedia(m, e.clientX, e.clientY, e.ctrlKey);
  settleTracks(); // also when it couldn't be placed
});

// Says why if this media can't go into the edit.
function cantPlace(m) {
  const why = placingTrouble(m);
  if (why) setStatusHint(why);
  return !!why;
}

// Overwrites what's under it; with Ctrl held, inserts instead (everything
// from that point on moves right to make room).
function dropMedia(m, clientX, clientY, insert) {
  if (cantPlace(m)) return;
  setMode('timeline');
  const d = dropTarget(m, clientX, clientY);
  commit();
  if (insert) openGap(d.start, snapFrame(d.len));
  if (trackKind(d.track) === 'video') putVideoAway(false); // so it can be seen
  const placed = addClip(m, d.track, d.start, d.marks.in, d.marks.out, true);
  settleTracks();
  if (!placed) return;
  setStatusHint(insert ? `Inserted ${m.name}: everything after it moved right` : `Placed ${m.name}`);
}

// Adds a clip to the end of its track (double-click in the bin, or a sequence's menu).
function appendToTimeline(m) {
  if (!m || !m.info || m.missing || cantPlace(m)) return;
  const track = trackFor(m);
  const end = trackEnd(track);
  setMode('timeline');
  const marks = sourceMarksFor(m);
  addClip(m, track, end, marks.in, marks.out);
  programSeek(end);
  followPlayhead();
}
