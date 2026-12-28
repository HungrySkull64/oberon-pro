'use strict';
// Slow motion with pictures drawn in between the ones that were filmed, so that it is smooth
// (engine/core/src/between.rs draws them). `smooth` on a clip asks for it.
// No page elements here (test/in-between.test.js); playback/clip-player.js plays them.

const slowestSpeed = (c) => (c.ramp ? Math.min(...c.ramp.map((p) => p.v)) : c.speed || 1);
const isSlowed = (c) => slowestSpeed(c) < 1;
const canBeSmooth = (c) => c.m.kind === 'video' && !!c.m.info?.video && c.use !== 'audio';
const isSmooth = (c) => !!c.smooth && canBeSmooth(c) && isSlowed(c);

// The media time of the picture that shows at media time `time`: where its frame starts, or
// that very time if a picture is drawn for it. What follows something in the picture goes by this.
function shownTime(c, time) {
  if (!c.m || isSmooth(c)) return time; // the library's sample scene has no media
  const fps = mediaFps(c.m);
  return Math.floor(time * fps + 1e-6) / fps;
}

const TIMES_MOST = 5 * 60; // seconds of the edit to list at once; a clip can be hours long

// The media times of clip c's pictures from media time `s` on, in the order they are shown.
// `back`: the media goes backwards. `every`: when the edit's pictures are, { from, fps }.
function timesToShow(c, s, back, every = { from: 0, fps: project.fps }) {
  const place = (t) => (t - every.from) * every.fps;
  const [first, last] = [Math.floor(place(visibleFrom(c)) + 1e-6), Math.ceil(place(visibleTo(c)) - 1e-6)];
  const way = !back === !c.back ? 1 : -1; // through the edit
  const start = Math.max(first, Math.min(last, Math.floor(place(timeOfPicture(c, s)) + 1e-3)));
  const count = Math.min(way > 0 ? last - start : start - first, Math.ceil(TIMES_MOST * every.fps)) + 1;
  return Float64Array.from({ length: count }, (_, i) => srcTime(c, every.from + (start + way * i) / every.fps));
}
