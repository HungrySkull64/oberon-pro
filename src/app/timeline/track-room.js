'use strict';
// How high the tracks are drawn. When they don't fill the timeline the sound tracks share
// the rest, so no empty strip is left under them. And the video tracks can be put away to
// edit sound alone: with the button beside +V and +A, or by scrolling on past the end
// over the track names. How high a track is meant to be stays in tracks.js.

const awayButton = $('t-video-away');
const trackRoom = {
  high: 0, // pixels there are for tracks
  away: false, // are the video tracks out of sight?
  heights: new Map(), // track id -> how high it is drawn; 0 for one out of sight
  held: null, // the id of a track being resized: the others fill up around it
};

const heightOf = (id) => trackRoom.heights.get(id) ?? trackById(id).h;

// Works the heights out again. Call it before drawing tracks or clips that may have changed.
function shareRoom() {
  const { high, away, held } = trackRoom;
  trackRoom.heights = sharedHeights(TRACKS, high, away, held);
}

// The timeline got taller or lower, or its scrollbar came or went (watched in start.js).
function roomChanged() {
  const high = tlBody.clientHeight - RULER_H - (scrollEl.offsetHeight - scrollEl.clientHeight);
  if (high === trackRoom.high || high <= 0) return;
  trackRoom.high = high;
  drawTracksAgain();
}

function drawTracksAgain() {
  renderTracks();
  renderClips();
}

function putVideoAway(away) {
  if (trackRoom.away === away) return;
  trackRoom.away = away;
  awayButton.textContent = away ? '▾ Video' : '▴ Video';
  awayButton.title = away ? 'Bring the video tracks back' : 'Put the video tracks out of sight, to edit sound';
  sayAs(awayButton, awayButton.title);
  drawTracksAgain();
  tlBody.scrollTop = 0;
}

awayButton.addEventListener('click', () => putVideoAway(!trackRoom.away));

// Over the track names the wheel scrolls the tracks. Scrolling on when the last is in
// sight takes the video tracks away; scrolling back up at the top brings them back. Only
// with a new turn of the wheel, not with the end of a long one.
const WHEEL_REST = 250; // ms
let wheeledAt = 0;

headsEl.addEventListener(
  'wheel',
  (e) => {
    if (e.altKey || e.ctrlKey || !e.deltaY) return;
    const fresh = e.timeStamp - wheeledAt > WHEEL_REST;
    wheeledAt = e.timeStamp;
    if (!fresh) return;
    const { scrollTop, scrollHeight, clientHeight } = tlBody;
    if (e.deltaY > 0 && scrollTop + clientHeight >= scrollHeight - 1) putVideoAway(true);
    else if (e.deltaY < 0 && scrollTop < 1) putVideoAway(false);
  },
  { passive: true },
);
