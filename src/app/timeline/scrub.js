'use strict';
// Dragging the playhead along the ruler. It follows the mouse freely, frame by
// frame; a press catches on edges and markers, and so does a drag with Shift. At
// the edge of the window the timeline scrolls along.
const FREE_PX = 3; // how far the mouse must move before a press becomes a drag
const EDGE_PX = 30; // how near the edge scrolling starts

const timeTag = make('div', 'time');
let scrubbing = null; // { x0, x, shift, moved } while the button is down

// Puts the playhead at x on the screen.
function seekToX(x, snapping) {
  const t = timeAtX(x);
  const h = snapping ? snapHit(t, snapPoints(new Set(), true)) : { t: snapFrame(t), hit: false };
  showSnap(h.hit ? h.t : null);
  programSeek(snapFrame(h.t));
  scrubSoundAt(tl.playhead);
  timeTag.textContent = timecode(tl.playhead, project.fps);
  const left = xOf(tl.playhead) - scrollEl.scrollLeft;
  timeTag.classList.toggle('left', left > scrollEl.clientWidth - 100);
}

// Pixels to scroll per frame with the mouse at x: more the further it is past the edge.
function edgePull(x) {
  const r = scrollEl.getBoundingClientRect();
  const past = Math.max(0, x - (r.right - EDGE_PX)) - Math.max(0, r.left + EDGE_PX - x);
  return Math.sign(past) * Math.min(40, Math.abs(past) / 3);
}

function scrollAlong() {
  if (!scrubbing) return;
  requestAnimationFrame(scrollAlong);
  const pull = scrubbing.moved ? edgePull(scrubbing.x) : 0;
  const before = scrollEl.scrollLeft;
  if (pull) scrollEl.scrollLeft += pull;
  if (scrollEl.scrollLeft !== before) seekToX(inView(scrubbing.x), scrubbing.shift);
}

// The playhead stays in sight when the mouse leaves the timeline.
function inView(x) {
  const r = scrollEl.getBoundingClientRect();
  return Math.max(r.left, Math.min(r.right - 1, x));
}

function endScrub() {
  scrubbing = null;
  endScrubSound();
  timeTag.remove();
  showSnap(null);
}

rulerEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  setMode('timeline');
  rulerEl.setPointerCapture(e.pointerId);
  if (grabMark(e)) return;
  scrubbing = { x0: e.clientX, x: e.clientX, shift: e.shiftKey, moved: false };
  seekToX(e.clientX, true);
  playheadEl.append(timeTag);
  requestAnimationFrame(scrollAlong);
});
rulerEl.addEventListener('pointermove', (e) => {
  if (!scrubbing) return;
  Object.assign(scrubbing, { x: e.clientX, shift: e.shiftKey });
  scrubbing.moved ||= Math.abs(e.clientX - scrubbing.x0) > FREE_PX;
  if (scrubbing.moved) seekToX(inView(e.clientX), e.shiftKey);
});
rulerEl.addEventListener('pointerup', endScrub);
rulerEl.addEventListener('lostpointercapture', endScrub);
