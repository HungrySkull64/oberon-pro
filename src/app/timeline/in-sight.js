'use strict';
// Where clips lie across the timeline, and which of them are drawn: those in sight and a
// screen more on each side, as a long edit has too many to draw at every change.
// No page elements here (test/in-sight.test.js).
const xOf = (t) => t * tl.zoom;
const tOf = (x) => Math.max(0, x / tl.zoom);

// In pixels from the timeline's start. The shortest clip can still be seen.
const clipSpan = (c) => ({ left: xOf(c.start), width: Math.max(2, xOf(clipLen(c))) });

// What to draw when the window shows `width` pixels from `left` on: [from, to].
const stretchToDraw = (left, width) => [left - width, left + 2 * width];
const coversView = ([from, to], left, width) => from <= left && to >= left + width;

function isInStretch(c, [from, to]) {
  const { left, width } = clipSpan(c);
  return left <= to && left + width >= from;
}
