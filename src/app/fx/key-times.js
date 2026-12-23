'use strict';
// Keyframes seen from the timeline: where the playhead goes for them, their marks on a
// clip, and moving the playhead from one to the next.

const CATCH_PX = 5; // how near a keyframe the mouse catches on it

// How far along clip c, from 0 to 1, the picture of media second t shows.
const alongClip = (c, t) => (timeOfPicture(c, t) - c.start) / clipLen(c);

// The frame of the timeline a clip's keyframe at media second t is on, inside the clip.
const timeOfKey = (c, t) => insideClip(c, snapFrame(timeOfPicture(c, t)));
const insideClip = (c, t) => Math.max(c.start, Math.min(clipEnd(c) - frameDur(), t));

// Where in clip c a place in a keyframe lane is, `along` from 0 to 1, as a frame of the
// timeline. It catches on keyframes at media seconds `times` that are nearer than `near`.
function timeInLane(c, along, times, near) {
  const caught = times
    .map((t) => ({ t, off: Math.abs(alongClip(c, t) - along) }))
    .filter(({ off }) => off <= near)
    .sort((a, b) => a.off - b.off);
  if (caught.length) return timeOfKey(c, caught[0].t);
  return insideClip(c, snapFrame(c.start + Math.max(0, Math.min(1, along)) * clipLen(c)));
}

// The clip's keyframe nearest to media second t that is on the same frame of the
// timeline, or t. Changing speed can leave keyframes between frames, and they should
// still be changed, not get another beside them.
function onKeyframe(c, t) {
  const near = (frameDur() * speedOf(c)) / 2 + 1e-6;
  let best = t;
  let off = near;
  for (const e of c.effects)
    for (const list of Object.values(e.keys || {}))
      for (const k of list)
        if (Math.abs(k.t - t) < off) {
          best = k.t;
          off = Math.abs(k.t - t);
        }
  return best;
}

// What dragging a keyframe changes about it, as { t, v }: never past the ones beside it.
// `x` and `y` are how far the mouse went, in a lane of `width` by `height`.
function draggedKey(c, p, { key, effects, range, x, y, width, height, shift, id }) {
  const sideways = Math.abs(x) >= Math.abs(y);
  const next = {};
  if (Math.abs(x) >= 3 && !(shift && !sideways)) {
    const keys = keysOf(
      effects.find((e) => e.id === id),
      p.key,
    );
    const i = keys.findIndex((k) => k.t === key.t);
    const t = pictureTime(c, timeInLane(c, alongClip(c, key.t) + x / width, [], 0));
    const step = frameDur() * speedOf(c);
    const lo = i ? keys[i - 1].t + step : -Infinity;
    const hi = i < keys.length - 1 ? keys[i + 1].t - step : Infinity;
    next.t = Math.max(lo, Math.min(hi, t));
  }
  if (range && Math.abs(y) >= 3 && !(shift && sideways)) {
    const [min, max] = range;
    const ends = { ...p, min, max };
    const along = alongOf(ends, key.v) - y / (height * 0.84);
    next.v = clampParam(p, valueAlong(ends, Math.max(0, Math.min(1, along))));
  }
  return next;
}

// Small marks along the bottom of a clip, one for each moment with a keyframe.
function keyMarks(c) {
  const times = new Set();
  for (const e of c.effects) {
    for (const k of Object.values(e.keys || {}).flat()) times.add(+k.t.toFixed(3));
  }
  return [...times]
    .filter((t) => t >= c.in - KEY_NEAR && t <= c.out)
    .map((t) => {
      const m = make('div', 'key-mark');
      m.style.left = `${alongClip(c, t) * 100}%`;
      return m;
    });
}

// Moves the playhead to the selected clip's (or linked pair's) next (1) or previous (-1) keyframe.
function goToKey(dir) {
  const now = tl.playhead;
  const times = adjustedClips().flatMap((c) => {
    const keys = c.effects.flatMap((e) => Object.values(e.keys || {}).flat());
    return keys.map((k) => snapFrame(timeOfPicture(c, k.t)));
  });
  const ahead = times.filter((t) => (dir > 0 ? t > now + KEY_NEAR : t < now - KEY_NEAR));
  if (!ahead.length) return;
  setMode('timeline');
  programSeek(dir > 0 ? Math.min(...ahead) : Math.max(...ahead));
  followPlayhead();
}
