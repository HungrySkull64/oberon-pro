'use strict';
// Where the tour's card goes: beside what it is about, without covering it. Sums only.
const TOUR_GAP = 14; // px between the two, and to the edge of the window

// The box around all of `boxes` ({ left, top, right, bottom }).
const boxAround = (boxes) => ({
  left: Math.min(...boxes.map((b) => b.left)),
  top: Math.min(...boxes.map((b) => b.top)),
  right: Math.max(...boxes.map((b) => b.right)),
  bottom: Math.max(...boxes.map((b) => b.bottom)),
});

// { left, top } for a card of `card` ({ w, h }) about `box`, in a window of `room` ({ w, h }):
// at its right, its left, under it or over it, whichever has the room, or else in the middle of it.
function besideBox(box, card, room) {
  const within = (at, size, most) => Math.max(TOUR_GAP, Math.min(at, most - size - TOUR_GAP));
  const left = within((box.left + box.right - card.w) / 2, card.w, room.w);
  const top = within((box.top + box.bottom - card.h) / 2, card.h, room.h);
  const wide = card.w + 2 * TOUR_GAP;
  const high = card.h + 2 * TOUR_GAP;
  if (room.w - box.right >= wide) return { left: box.right + TOUR_GAP, top };
  if (box.left >= wide) return { left: box.left - TOUR_GAP - card.w, top };
  if (room.h - box.bottom >= high) return { left, top: box.bottom + TOUR_GAP };
  if (box.top >= high) return { left, top: box.top - TOUR_GAP - card.h };
  return { left, top };
}
