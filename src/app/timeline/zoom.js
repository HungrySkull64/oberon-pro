'use strict';
// Scrolling and zooming the timeline, and keeping the playhead in view.
// Zoomed out as far as it goes: the whole edit fits, however long it is.
const fitZoom = () => (scrollEl.clientWidth - 40) / Math.max(1, tlDuration());
const minZoom = () => Math.max(0.01, Math.min(2, fitZoom()));

function zoomBy(f, clientX) {
  const r = scrollEl.getBoundingClientRect();
  const x = clientX === undefined ? xOf(tl.playhead) - scrollEl.scrollLeft : clientX - r.left;
  const t = tOf(scrollEl.scrollLeft + x);
  tl.zoom = Math.max(minZoom(), Math.min(project.fps * 40, tl.zoom * f));
  renderTimeline();
  scrollEl.scrollLeft = xOf(t) - x;
}

function zoomFit() {
  if (!tlDuration()) return;
  tl.zoom = Math.max(minZoom(), fitZoom());
  scrollEl.scrollLeft = 0;
  renderTimeline();
}

// Keeps the playhead in view while playing.
function followPlayhead() {
  const x = xOf(tl.playhead);
  if (x < scrollEl.scrollLeft || x > scrollEl.scrollLeft + scrollEl.clientWidth - 40)
    scrollEl.scrollLeft = Math.max(0, x - 60);
}

// Wheel: scroll sideways; Ctrl+wheel (or Alt+wheel) zooms around the pointer.
scrollEl.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || e.altKey) {
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1.25 : 0.8, e.clientX);
    } else if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      scrollEl.scrollLeft += e.deltaY;
    }
  },
  { passive: false },
);

scrollEl.addEventListener('scroll', () => {
  renderRuler();
  clipsMayShow();
});
new ResizeObserver(clipsMayShow).observe(scrollEl);
window.addEventListener('resize', clipsMayShow); // also when it moves to a sharper screen
