'use strict';
// Dragging a clip past the last track makes a new one there: below the sound tracks or
// above the video ones. One drag makes no more than it needs, and when it ends those
// that stayed empty go again. Near the top or bottom edge the tracks scroll along.
// Files and media are dragged by the computer, which says nothing once the mouse has left
// the tracks: for them the last few pixels count as past the end.

const PAST_PX = 8; // how far past the last track the mouse has to be
const PULL_PX = 26; // how near the edge scrolling starts

// While a drag has made tracks: { tracks, steps, kinds }, those there were before, how many
// undo steps, and which kinds it made.
let grown = null;

const DROP_PX = 12; // how high the strip at the very end is that means a new track

const lanesInSight = () => [...lanesEl.children].filter((lane) => !lane.hidden).map((l) => l.getBoundingClientRect());
// Where the tracks can be seen: from the ruler to the scrollbar.
function tracksView() {
  const { top } = tlBody.getBoundingClientRect();
  return { top: top + RULER_H, bottom: top + RULER_H + trackRoom.high };
}

// The kind of track the mouse is past the end of, or null.
function pastTracks(y, within) {
  const lanes = lanesInSight();
  if (y < lanes[0].top - (within ? 0 : PAST_PX)) return 'video';
  const { bottom } = lanes.at(-1);
  if (!within) return y > bottom + PAST_PX ? 'audio' : null;
  return bottom <= tracksView().bottom + 1 && y > bottom - DROP_PX ? 'audio' : null;
}

// The track under the mouse. Past the end it is a new one, if `kinds` has that kind, or
// null. `within`: the mouse can't leave the tracks (see above).
function trackUnder(y, kinds, within) {
  const kind = pastTracks(y, within);
  if (kind && kinds.includes(kind) && !(kind === 'video' && trackRoom.away)) {
    if (!grown?.kinds.has(kind)) growTracks(kind);
    return outermost(kind).id;
  }
  if (kind && !within) return null;
  // Just past the end still means the last one, and out of sight the nearest in sight.
  const [lanes, view] = [lanesInSight(), tracksView()];
  const [top, bottom] = [lanes[0].top, lanes.at(-1).bottom - 1];
  const at = within ? y : Math.max(view.top, Math.min(view.bottom - 1, y));
  return laneAt(Math.max(top, Math.min(bottom, at)));
}

const outermost = (kind) => (kind === 'video' ? TRACKS[0] : TRACKS[TRACKS.length - 1]);

function growTracks(kind, count = 1) {
  grown ||= { tracks: TRACKS.map((t) => ({ ...t })), steps: tl.undo.length, kinds: new Set() };
  grown.kinds.add(kind);
  for (let i = 0; i < count; i++) addTrack(kind);
  drawTracksAgain();
  tlBody.scrollTop = kind === 'video' ? 0 : tlBody.scrollHeight;
}

// Makes the tracks that clips on `tracks` (all of one kind) need to go `down` tracks down.
function makeRoomBelow(tracks, down) {
  const kind = trackKind(tracks[0]);
  const list = tracksOf(kind).map((t) => t.id);
  const places = tracks.map((id) => list.indexOf(id) + down);
  const missing = kind === 'video' ? -Math.min(...places) : Math.max(...places) - (list.length - 1);
  if (missing > 0) growTracks(kind, missing);
}

// After the drag: new tracks that nothing is on go again, and undo takes the others back too.
function settleTracks() {
  if (!grown) return;
  const { tracks, steps } = grown;
  grown = null;
  const used = (t) => tracks.some((x) => x.id === t.id) || tl.clips.some((c) => c.track === t.id);
  if (tl.undo[steps]) tl.undo[steps].tracks = tracks;
  if (TRACKS.every(used)) return;
  setTracks(TRACKS.filter(used));
  renderTimeline();
}

// ---------- Scrolling along ----------

// How far the tracks may go for a clip of this kind: until all of its own are in sight.
function scrollReach(kind) {
  const { high } = trackRoom;
  const video = tracksOf('video').reduce((sum, t) => sum + heightOf(t.id), 0);
  const all = TRACKS.reduce((sum, t) => sum + heightOf(t.id), 0);
  return kind === 'video' ? [0, Math.max(0, video - high)] : [video, Math.max(0, all - high)];
}

// Pixels to scroll per frame with the mouse at y, for a drag that began at y0.
function pullAt(y, y0) {
  const { top, bottom } = tracksView();
  const up = Math.max(0, top + PULL_PX - y);
  const down = Math.max(0, y - (bottom - PULL_PX));
  if (up && y < y0 - PAST_PX) return -Math.min(16, up / 3);
  return down && y > y0 + PAST_PX ? Math.min(16, down / 3) : 0;
}

// Scrolls one frame's worth; says whether anything moved.
function scrollTracks(kind, y, y0) {
  const pull = pullAt(y, y0);
  if (!pull) return false;
  const [least, most] = scrollReach(kind);
  const before = tlBody.scrollTop;
  const to = before + pull;
  tlBody.scrollTop = pull < 0 ? Math.min(before, Math.max(least, to)) : Math.max(before, Math.min(most, to));
  return tlBody.scrollTop !== before;
}
