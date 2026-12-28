'use strict';
// How fast clips play. `speed` on a clip is how many seconds of its media go by in
// one of the timeline; without it, 1. With a `ramp` instead, that changes on the way
// (ramp.js). `back`: it plays backwards. Its sound keeps its pitch (sound/stretch.js).
// No page elements here (test/speed.test.js); speed-window.js is the window.

const SPEED_RANGE = [0.1, 10];
const SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4];

const isSpeed = (x) => typeof x === 'number' && x >= SPEED_RANGE[0] && x <= SPEED_RANGE[1];
const isRamp = (list) =>
  Array.isArray(list) &&
  list.length > 0 &&
  list.every((p, i) => Number.isFinite(p?.t) && isSpeed(p.v) && (!i || p.t > list[i - 1].t));
const speedText = (speed) => `${+speed.toFixed(2)}×`;

// A slider's place (0..1) for a speed and back: halving and doubling are as far apart.
const speedAlong = (speed) => Math.log(speed / SPEED_RANGE[0]) / Math.log(SPEED_RANGE[1] / SPEED_RANGE[0]);
const speedAt = (along) => SPEED_RANGE[0] * Math.pow(SPEED_RANGE[1] / SPEED_RANGE[0], along);
const goodSpeed = (speed) => Math.max(SPEED_RANGE[0], Math.min(SPEED_RANGE[1], Math.round(speed * 100) / 100));

// A clip's speed in a few signs: "2×", "0.25–1×" for a ramp, with an arrow if it plays
// backwards.
function speedLabel(c) {
  const speeds = c.ramp ? c.ramp.map((p) => p.v) : [speedOf(c)];
  const [least, most] = [Math.min(...speeds), Math.max(...speeds)];
  const text = least < most ? `${+least.toFixed(2)}–${speedText(most)}` : speedText(most);
  return c.back ? `◀ ${text}` : text;
}

// Changes how a clip plays. `how`: its speed, or the shape of a ramp (ramp.js), and
// `back` and `smooth` (in-between.js); without those it stays as it was. The shape goes over `span` of the media.
// The clip lasts whole frames, and never goes past its media's end.
function setPlaying(c, { speed, shape, back = !!c.back, smooth = !!c.smooth }, span = [c.in, c.out]) {
  if (speed || shape) {
    delete c.speed;
    delete c.ramp;
  }
  if (shape) c.ramp = rampOver(shape, span, back);
  else if (speed && speed !== 1) c.speed = speed;
  if (back) c.back = true;
  else delete c.back;
  if (smooth && canBeSmooth(c) && isSlowed(c)) c.smooth = true;
  else delete c.smooth;
  const frames = Math.max(1, Math.round(clipLen(c) * project.fps));
  const most = Math.floor(clipLen({ ...c, out: mediaLength(c.m) }) * project.fps + 1e-6);
  setLength(c, Math.max(1, Math.min(frames, most)) / project.fps);
}

// Plays clips, and the halves linked to them, another way (see setPlaying). What follows
// on their tracks moves along, so nothing is covered and no gap appears.
function changeSpeed(clips, how) {
  const todo = [...new Set(clips.flatMap((c) => [c, linkedClip(c)]))].filter((c) => c && unlocked(c) && !isStill(c.m));
  todo.sort((a, b) => a.start - b.start);
  while (todo.length) {
    const c = todo.shift();
    const half = todo.indexOf(linkedClip(c));
    const both = [c, ...(half < 0 ? [] : todo.splice(half, 1))];
    const ends = both.map((x) => [x, clipEnd(x)]);
    const oldEnd = Math.max(...ends.map(([, end]) => end));
    const after = followers(ends);
    const span = [c.in, c.out]; // one ramp for both halves, or they'd fall out of step
    for (const x of both) setPlaying(x, how, span);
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
