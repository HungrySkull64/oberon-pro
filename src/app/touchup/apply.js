'use strict';
// Puts a touch-up on the timeline: the cuts, the picture's frame, the cleaner
// voice and the fade at the end. They are ordinary cuts and effects, so everything
// can be changed afterwards. No page elements here.

const TOUCH_FADE = 1.2; // seconds

// The halves of clip c that hold its picture and its sound (maybe the same clip).
function touchHalves(c) {
  const both = [c, linkedClip(c)].filter(Boolean);
  return {
    picture: both.find((x) => takesEffects(x, 'video')),
    sound: both.find((x) => takesEffects(x, 'audio')),
  };
}

// The effects with this one put in, in place of any there was of its type.
const withFresh = (effects, fresh) => [...effects.filter((e) => e.type !== fresh.type), fresh];

// Takes [from, to) of the media out of what was clip c, starting at `start`. Later
// cuts go first, so the times before them still hold.
function cutClip(c, cuts) {
  const spans = joinedCuts(cuts).map(([a, b]) => timeSpan(c, Math.max(a, c.in), Math.min(b, c.out)));
  for (const [from, to] of spans.sort((p, q) => q[0] - p[0])) {
    if (to - from >= frameDur()) takeOutPart(c.track, from, to, true);
  }
}

// Fades out the pieces that end at `to`, the end of it all.
function fadeOutAt(pieces, to) {
  for (const x of pieces) {
    if (clipEnd(x) < to - frameDur() / 2 || nextAdjacent(x)) continue;
    Object.assign(x, { tout: Math.min(TOUCH_FADE, clipLen(x) / 2), toutKind: 'dissolve' });
  }
}

// look: { frame: Backdrop's settings or null, voice: an effect or null, fade: true or false }.
// Gives the stretch of timeline the result takes: [from, to].
function touchUpClip(c, cuts, look) {
  const { picture, sound } = touchHalves(c);
  if (picture && look.frame) picture.effects = withFresh(picture.effects, makeEffect('backdrop', look.frame));
  if (sound && look.voice) sound.effects = withFresh(sound.effects, look.voice);
  const whole = { ...(sound || picture) };
  // What the clip becomes, piece by piece: everything here that wasn't here before.
  const others = new Set(tl.clips.filter((x) => x !== picture && x !== sound).map((x) => x.id));
  cutClip(whole, cuts);
  dropSlivers();
  const pieces = tl.clips.filter((x) => !others.has(x.id));
  const to = Math.max(whole.start, ...pieces.map(clipEnd));
  if (look.fade) fadeOutAt(pieces, to);
  tl.selected = new Set(pieces.map((x) => x.id));
  return [whole.start, to];
}
