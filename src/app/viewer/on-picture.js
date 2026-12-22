'use strict';
// Sums about pictures in the frame: which clip is under the mouse, how big a
// clip must be to fill the frame, and where the guides go. No page elements, so
// it can be tested on its own (test/on-picture.test.js).

// The part of the frame a clip's picture covers at 100%: { w, h }, each 0..1.
function fittedPart(media, frame) {
  const k = Math.min(frame.w / media.w, frame.h / media.h);
  return { w: (media.w * k) / frame.w, h: (media.h * k) / frame.h };
}

// The size in percent at which a picture just covers the whole frame. Rounded up
// a little, so no thin line is left at an edge.
function fillingSize(media, frame) {
  const part = fittedPart(media, frame);
  return Math.ceil(1000 / Math.min(part.w, part.h)) / 10;
}

// Is a place in the frame (0..1 each way) on a clip's picture? `at`: how the clip
// is moved, resized and turned (see clipPlacement).
function onPicture(at, media, frame, place) {
  const part = fittedPart(media, frame);
  const [u, v] = frameToPicture(at, place, frame.w, frame.h);
  return Math.abs(u - 0.5) <= part.w / 2 && Math.abs(v - 0.5) <= part.h / 2;
}

// The part of the frame to keep words and faces in, as margins 0..1. Phone apps
// lay buttons and captions over a vertical video: these clear TikTok, Reels and
// Shorts together (220 px at the top, 440 bottom, 60 left, 160 right of 1080×1920).
// The apps publish no exact numbers and move things around, so this is a guide.
function safeMargins(frame) {
  if (frame.h > frame.w) return { top: 220 / 1920, bottom: 440 / 1920, left: 60 / 1080, right: 160 / 1080 };
  return { top: 0.05, bottom: 0.05, left: 0.05, right: 0.05 };
}
