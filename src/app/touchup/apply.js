'use strict';
// Puts a touch-up on the timeline: the cuts, the picture's frame, the voice's level
// and the fade at the end. They are ordinary cuts and effects, so
// everything can be changed afterwards. No page elements here.

const TOUCH_FADE = 1.2; // seconds

// The halves of clip c that hold its picture and its sound (maybe the same clip).
function touchHalves(c) {
  const both = [c, linkedClip(c)].filter(Boolean);
  return {
    picture: both.find((x) => takesEffects(x, 'video')),
    sound: both.find((x) => takesEffects(x, 'audio')),
  };
}

// The effects with one of this type put in, in place of any there was.
function withFresh(effects, type, params) {
  return [...effects.filter((e) => e.type !== type), makeEffect(type, params)];
}

// Takes [from, to) of the media out of what was clip c, starting at `start`. Later
// cuts go first, so the times before them still hold.
function cutClip({ track, start, in: from, out }, cuts) {
  for (const [a, b] of joinedCuts(cuts).reverse()) {
    const [x, y] = [Math.max(a, from), Math.min(b, out)];
    if (y - x >= frameDur()) takeOutPart(track, start + x - from, start + y - from, true);
  }
}

// look: { frame: Backdrop's settings or null, boost: dB, fade: true or false }.
// Gives the stretch of timeline the result takes: [from, to].
function touchUpClip(c, cuts, look) {
  const { picture, sound } = touchHalves(c);
  if (picture && look.frame) picture.effects = withFresh(picture.effects, 'backdrop', look.frame);
  if (sound && look.boost > 0) sound.effects = withFresh(sound.effects, 'limiter', { boost: look.boost });
  const whole = { ...(sound || picture) };
  // What the clip becomes, piece by piece: everything here that wasn't here before.
  const others = new Set(tl.clips.filter((x) => x !== picture && x !== sound).map((x) => x.id));
  cutClip(whole, cuts);
  dropSlivers();
  const pieces = tl.clips.filter((x) => !others.has(x.id));
  const to = Math.max(whole.start, ...pieces.map(clipEnd));
  if (look.fade) {
    for (const x of pieces) {
      if (clipEnd(x) < to - frameDur() / 2 || nextAdjacent(x)) continue;
      Object.assign(x, { tout: Math.min(TOUCH_FADE, clipLen(x) / 2), toutKind: 'dissolve' });
    }
  }
  tl.selected = new Set(pieces.map((x) => x.id));
  return [whole.start, to];
}
