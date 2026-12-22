'use strict';
// How fast clips play. `speed` on a clip is how many seconds of its media go by in
// one of the timeline; without it, 1. Its sound keeps its pitch (sound/stretch.js).
// No page elements here (test/speed.test.js); speed-window.js is the window.

const SPEED_RANGE = [0.1, 10];
const SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4];

const isSpeed = (x) => typeof x === 'number' && x >= SPEED_RANGE[0] && x <= SPEED_RANGE[1];
const speedText = (speed) => `${+speed.toFixed(2)}×`;

// A slider's place (0..1) for a speed and back: halving and doubling are as far apart.
const speedAlong = (speed) => Math.log(speed / SPEED_RANGE[0]) / Math.log(SPEED_RANGE[1] / SPEED_RANGE[0]);
const speedAt = (along) => SPEED_RANGE[0] * Math.pow(SPEED_RANGE[1] / SPEED_RANGE[0], along);
const goodSpeed = (speed) => Math.max(SPEED_RANGE[0], Math.min(SPEED_RANGE[1], Math.round(speed * 100) / 100));

// How long a clip gets at a speed: whole frames, and never past its media's end.
function lengthAt(c, speed) {
  const frames = Math.max(1, Math.round(((c.out - c.in) / speed) * project.fps));
  const most = Math.floor(((mediaLength(c.m) - c.in) / speed) * project.fps + 1e-6);
  return Math.max(1, Math.min(frames, most)) / project.fps;
}

function setClipSpeed(c, speed) {
  const len = lengthAt(c, speed);
  c.out = c.in + len * speed;
  if (speed === 1) delete c.speed;
  else c.speed = speed;
}

// Plays clips, and the halves linked to them, at a speed. What follows on their
// tracks moves along, so nothing is covered and no gap appears.
function changeSpeed(clips, speed) {
  const todo = [...new Set(clips.flatMap((c) => [c, linkedClip(c)]))].filter((c) => c && unlocked(c) && !isStill(c.m));
  todo.sort((a, b) => a.start - b.start);
  while (todo.length) {
    const c = todo.shift();
    const half = todo.indexOf(linkedClip(c));
    const both = [c, ...(half < 0 ? [] : todo.splice(half, 1))];
    const ends = both.map((x) => [x, clipEnd(x)]);
    const oldEnd = Math.max(...ends.map(([, end]) => end));
    const after = followers(ends);
    for (const x of both) setClipSpeed(x, speed);
    slideTogether(after, Math.max(...both.map(clipEnd)) - oldEnd);
  }
}

// What comes after these [clip, end] pairs on their tracks, with linked halves
// elsewhere and what comes after those, so that nothing falls out of step.
function followers(ends) {
  const found = new Set();
  const add = (track, from) => {
    for (const c of tl.clips) {
      if (c.track !== track || c.start < from - 1e-6 || found.has(c) || !unlocked(c)) continue;
      found.add(c);
      const half = linkedClip(c);
      if (half) add(half.track, half.start);
    }
  };
  for (const [c, end] of ends) add(c.track, end);
  for (const [c] of ends) found.delete(c);
  return found;
}

// Moves clips by the same time, or as far back as there is room for all of them.
function slideTogether(clips, by) {
  const others = tl.clips.filter((c) => !clips.has(c));
  for (const c of clips) {
    const before = others.filter((x) => x.track === c.track && x.start < c.start).map(clipEnd);
    by = Math.max(by, Math.max(0, ...before) - c.start);
  }
  for (const c of clips) c.start = snapFrame(c.start + by);
}
