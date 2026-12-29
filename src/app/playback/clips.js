'use strict';
// When clips are on screen or heard, and how strongly: their reach into
// transitions, and which pictures are layered at a given time. The preview and
// the export both follow this. No page elements here.

// Where in its media a clip's picture is at timeline time t (held at the media's ends).
function srcTime(c, t) {
  const s = pictureTime(c, t);
  // A sequence that has become shorter since shows nothing past its end.
  const len = isSequence(c.m) && c.out > mediaLength(c.m) + 1e-6 ? Infinity : mediaLength(c.m);
  return Math.max(0, Math.min(s, Number.isFinite(len) ? len - 0.5 / mediaFps(c.m) : s));
}

// How far a clip reaches beyond its edges to overlap a crossfade.
function reachBefore(c) {
  return c.tin > 0 ? c.tin * shareBefore(c) : 0;
}

function reachAfter(c) {
  const n = nextAdjacent(c);
  return n && n.tin > 0 ? n.tin * (1 - shareBefore(n)) : 0;
}
function visibleFrom(c) {
  return c.start - reachBefore(c);
}
function visibleTo(c) {
  return clipEnd(c) + reachAfter(c);
}

// The furthest that any transition on the timeline reaches past a cut.
function longestReach() {
  let most = 0;
  for (const c of tl.clips) {
    const share = (c.tinAt ?? 50) / 100;
    const reach = c.tin > 0 ? c.tin * Math.max(Math.abs(share), Math.abs(1 - share)) : 0;
    if (reach > most) most = reach;
  }
  return most;
}

// The clips that may be on screen or heard somewhere from a to b. Ask only these for
// visibleFrom and visibleTo: they look for neighbours, which takes long for every clip of a big edit.
function clipsNear(a, b) {
  const reach = longestReach() + 1e-6;
  return tl.clips.filter((c) => c.start - reach <= b && clipEnd(c) + reach >= a);
}

// 0..1: how loud a clip is at t, from its transitions (equal-power curves).
// What transitions do to the picture is in fx/layers.js.
function transitionMix(c, t) {
  let k = 1;
  const ramp = (a) => Math.sin((a * Math.PI) / 2);
  const blends = blendsOf(c);
  for (const b of blends) {
    const { from, to } = transitionSpan(b.holder);
    if (t < to && t >= from) k *= mixLevel(b, t) * matchedLoudness(b, c, t);
    else if (b.side === 'arriving' ? t < from : t >= to) k = 0;
  }
  const [mixedIn, mixedOut] = ['arriving', 'leaving'].map((side) => blends.some((b) => b.side === side));
  if (c.tin > 0 && !mixedIn) k *= ramp(transitionProgress({ clip: c, side: 'tin' }, t));
  const n = nextAdjacent(c);
  if (mixedOut) return k;
  if (n && n.tin > 0) k *= ramp(1 - transitionProgress({ clip: n, side: 'tin' }, t));
  else if (c.tout > 0) k *= ramp(1 - transitionProgress({ clip: c, side: 'tout' }, t));
  return k;
}

const CUT_SOFTNESS = 0.003; // seconds

// How loud a clip is this close to a bare cut, 0..1: sound that starts or stops
// in the middle of a wave clicks, so it takes a moment. Not where the sound just
// carries on into the next clip, or where the media itself starts or ends.
function softCut(c, t) {
  const [sinceStart, untilEnd] = [t - c.start, clipEnd(c) - t];
  if (sinceStart >= CUT_SOFTNESS && untilEnd >= CUT_SOFTNESS) return 1;
  const carriesOn = (a, b) => {
    if (!a || !b || a.m !== b.m || !a.back !== !b.back || Math.abs(lastOf(a) - firstOf(b)) > 1e-4) return false;
    return Math.abs(speedNow(a, b.start) - speedNow(b, b.start)) < 1e-6;
  };
  const mediaEnds = (s) => s <= 0 || s >= mediaLength(c.m) - 1e-6;
  if (sinceStart < CUT_SOFTNESS) {
    if (c.tin > 0 || mediaEnds(firstOf(c)) || carriesOn(prevAdjacent(c), c)) return 1;
    return Math.max(0, sinceStart / CUT_SOFTNESS);
  }
  const next = nextAdjacent(c);
  if ((next ? next.tin : c.tout) > 0 || mediaEnds(lastOf(c)) || carriesOn(c, next)) return 1;
  return Math.max(0, untilEnd / CUT_SOFTNESS);
}

// Every picture visible at t, bottom first, with how strongly it shows (alpha).
function layersAt(t) {
  const out = [];
  const near = clipsNear(t, t);
  for (const tr of [...TRACKS].reverse()) {
    if (tr.kind !== 'video' || tr.hide) continue;
    const here = near.filter(
      (c) => c.track === tr.id && !c.disabled && visibleFrom(c) <= t + 1e-9 && visibleTo(c) > t + 1e-9,
    );
    // Outgoing before incoming, so the incoming one fades in on top.
    here.sort((a, b) => a.start - b.start);
    for (const c of here) {
      const transitions = pictureTransitions(c, t);
      out.push({ clip: c, t, alpha: dissolveAlpha(transitions), transitions });
    }
  }
  return out;
}

// How much a clip is enlarged (1 = fits the frame). Export decodes enlarged clips
// at a bigger size so they stay sharp.
const clipZoom = (c) => (largestScale(c) / 100) * steadyEnlarges(c);

// Is the clip heard? Not if it is only the picture of a video whose sound was split off.
// Muted tracks, and tracks left out of a solo, aren't heard either.
const hasSound = (c) => !!(c.m.info && c.m.info.audio) && c.use !== 'video' && !c.disabled && trackHeard(c.track);
