'use strict';
// Recording pictures onto the timeline: which moment each belongs to, and where a
// camera or a screen lands. No page elements here (test/film.test.js); camera.js has
// the cameras and self-view.js shows what is filmed.

const CORNER = { wide: 0.28, tall: 0.45 }; // how much of the frame's width the camera gets
const CLOCK_DRIFT = 0.01; // ms a picture; more than two clocks ever drift apart

// Says when each picture was taken, in AudioContext time, so that it goes with the sound.
// Pictures carry a time of their own (`stamp`, in µs) from a clock that began who knows
// when, and reach us sooner or later: the quickest ones tell how far the clocks are apart.
function filmClock() {
  let apart = Infinity;
  return (stamp, now, heard) => {
    apart = Math.min(apart + CLOCK_DRIFT, now - stamp / 1000);
    return heard - (now - stamp / 1000 - apart) / 1000;
  };
}

// Cameras skip pictures and slow down in the dark, and a screen gives none while nothing
// moves. A film has one for every moment, so this says how many times to repeat the one
// before (`again`) and whether to use the new one, taken `t` seconds into the film.
function filmSlots(fps) {
  let next = 0; // the first moment without a picture
  return {
    add(t) {
      const early = t * fps - next;
      if (early <= -1) return { again: 0, use: false };
      const again = Math.max(0, Math.floor(early));
      next += again + 1;
      return { again, use: true };
    },
    // How often to repeat the last one, for a film of t seconds.
    end(t) {
      const again = Math.max(0, Math.round(t * fps) - next);
      next += again;
      return again;
    },
  };
}

// Where a camera's picture goes, as Transform settings: all over the frame, or in the
// corner where phone apps have no buttons.
function cameraPlace(size, frame, corner) {
  if (!corner) return { x: 0, y: 0, scale: fillingSize(size, frame) };
  const part = fittedPart(size, frame);
  const w = frame.w >= frame.h ? CORNER.wide : CORNER.tall;
  const h = (part.h * w) / part.w;
  const free = safeMargins(frame);
  const unit = unitFrame(frame);
  return {
    x: Math.round((0.5 - free.right - w / 2) * unit.w),
    y: Math.round((0.5 - free.bottom - h / 2) * unit.h),
    scale: Math.round((1000 * w) / part.w) / 10,
  };
}

// The same place as part of the frame: { x, y, w, h }, each 0..1 (more if it is cut off).
function placeInFrame({ x, y, scale }, size, frame) {
  const part = fittedPart(size, frame);
  const unit = unitFrame(frame);
  const [w, h] = [part.w, part.h].map((side) => (side * scale) / 100);
  return { x: 0.5 + x / unit.w - w / 2, y: 0.5 + y / unit.h - h / 2, w, h };
}

// The video track a film from t to `to` goes on: the bottom one if there is no picture
// yet, or else over what is there; undefined if none is free.
function filmTrack(t, to = Infinity) {
  const free = freeTrackOnTop(t, to);
  const base = trackById(baseTrack('video'));
  const there = (c) => trackKind(c.track) === 'video' && c.start < to - 1e-6 && clipEnd(c) > t + 1e-6;
  return base.lock || base.hide || tl.clips.some(there) ? free : base.id;
}

// Puts finished films on the timeline as one undo step, the first at the bottom, each
// with its sound: [{ m, place }], where `place` is its Transform. Gives their clips.
function placeFilms(films, t) {
  const before = snapshot();
  const added = [];
  for (const { m, place } of films) {
    const len = snapFrame(mediaLength(m));
    const track = filmTrack(t, t + len) ?? trackOnTop(t, t + len);
    if (!track || !(len > 0)) continue;
    const c = newClip(m, track, t, 0, len);
    if (place && (place.x || place.y || place.scale !== 100)) c.effects = [makeEffect('transform', place)];
    const sound = hasPictureAndSound(m) && soundTrackForTake(t, t + len);
    const clips = sound ? linkedPair(c, sound) : [c];
    tl.clips.push(...clips);
    added.push(...clips);
  }
  if (!added.length) return added;
  commit(before);
  tl.selected = new Set(added.map((c) => c.id));
  timelineChanged();
  return added;
}
