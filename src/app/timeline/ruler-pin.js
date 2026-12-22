'use strict';
// With many tracks the timeline scrolls down; the ruler (to drag the playhead
// and marks) and the corner with +V and +A stay pinned at the top, and so does
// the playhead's head.

const tlBody = $('tl-body');

function pinRuler() {
  const y = tlBody.scrollTop;
  const shift = y ? `translateY(${y}px)` : '';
  for (const el of [rulerEl, headsEl.firstElementChild, playheadEl.querySelector('.cap')]) el.style.transform = shift;
}

tlBody.addEventListener('scroll', pinRuler, { passive: true });
