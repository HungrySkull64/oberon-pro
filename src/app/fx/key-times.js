'use strict';
// Keyframes seen from the timeline: their marks on a clip, and moving the
// playhead from one to the next.

// How far along clip c, from 0 to 1, the picture of media second t shows.
const alongClip = (c, t) => (timeOfPicture(c, t) - c.start) / clipLen(c);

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
