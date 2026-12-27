'use strict';
// How the Steady effect moves a clip's picture, and with it what goes by places on the
// picture as it was filmed: the subject that Reframe or a text follows. No page elements here
// (test/steady.test.js).

// A made-up shake for the library's tile, whose scene holds still: the less steady, the more.
function sampleShake({ strength }, t) {
  const much = 1 - strength / 100;
  const sway = (a, b) => much * (Math.sin(t * a) + 0.6 * Math.sin(t * b + 1));
  const turn = 0.02 * sway(9, 17);
  return { x: 0.03 * sway(13, 23), y: 0.03 * sway(11, 27), turn, zoom: 1.15, shape: 16 / 9 };
}

// The values of clip c's Steady effect at media time `time`, once it is known how the camera
// moved.
function steadyOn(c, time) {
  const e = clipEffects(c, 'video').find((x) => EFFECT_BY_TYPE.get(x.type).steadies);
  const motion = e?.params.motion;
  // An effect pasted on another video has the first one's motion for a moment.
  return motion && (motion === 'sample' || isMotionOf(motion, c.m)) ? paramsAt(e, time) : null;
}

// What the effect's shader needs, or null when there is nothing to do.
function steadyValues(p, time) {
  const at = p.motion === 'sample' ? sampleShake(p, time) : steadyAt(p, time);
  if (!at) return null;
  const part = fittedPart({ w: at.shape, h: 1 }, unitFrame(project));
  return {
    ...{ uShift: [at.x, at.y], uTurned: at.turn, uZoom: at.zoom },
    ...{ uShape: at.shape, uPart: [part.w, part.h] },
  };
}

// How much more than usual a clip's picture is enlarged to hide the edges.
function steadyEnlarges(c) {
  const e = findEffect(c, 'steady');
  return e ? steadyZoom(e) : 1;
}

// What `make` gives, remembered for a thing and the effect's values `p`.
const steadiedKept = new WeakMap(); // thing -> { all, made }
function steadiedOnce(thing, p, make) {
  const all = steadyOf(p);
  const kept = steadiedKept.get(thing);
  if (kept?.all === all) return kept.made;
  const made = make();
  steadiedKept.set(thing, { all, made });
  return made;
}

const inPicture = (v) => Math.max(0, Math.min(1, v));

// A track of Reframe's (reframe/track.js) with its places where they are once steadied.
function steadiedTrack(track, p) {
  if (!p || !isTrack(track)) return track;
  const look = ([frame, left, top, right, bottom, middle]) => {
    const at = steadyAt(p, (frame * track.rate[1]) / track.rate[0]);
    const y = (top + bottom) / 2;
    const [[l], [r], [m, my]] = [left, right, middle].map((x) => steadiedPlace(at, [x, y]));
    const half = ((bottom - top) / 2) * (at?.zoom ?? 1);
    return [frame, ...[l, my - half, r, my + half, m].map(inPicture)];
  };
  return steadiedOnce(track, p, () => ({ ...track, looks: track.looks.map(look) }));
}

// A subject's path (subject/path.js) through the frames of `reel`, the same way.
function steadiedPath(path, reel, p) {
  if (!p) return path;
  return steadiedOnce(path, p, () =>
    path.map((place, i) => {
      const at = steadyAt(p, ((reel.first + i) * reel.rate[1]) / reel.rate[0]);
      const [x, y] = steadiedPlace(at, [place.x, place.y]);
      return { ...place, x, y, size: place.size * (at?.zoom ?? 1) };
    }),
  );
}
