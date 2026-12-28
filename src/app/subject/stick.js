'use strict';
// Text and shapes that stick to a subject: where they are carried to as it moves
// (test/stick.test.js). No page elements here; stick-face.js is the button.
//
// The text or shape names the outlines of its subject (`reel`, see reel.js) and where that
// was when it was stuck on (`stuckAt`: { x, y, size }). Its own place stays as it is, and is
// carried by as much as the subject has moved since. Clips that show the subject have the
// reel's id in `followed`. They keep it when they are cut, moved, sped up or resized, so
// what sticks to them stays on it.

const NOT_CARRIED = { x: 0, y: 0, scale: 1 };
const GROWS = { least: 0.1, most: 10 };
const PIECES_GAP = 10; // seconds of video cut out between two pieces that are followed as one

const showsSubject = (c, reel) => (c.followed || []).includes(reel);
const overlap = (a, b) => a.start < clipEnd(b) - 1e-9 && clipEnd(a) > b.start + 1e-9;

// The clip under c that shows the subject at time t, or else the nearest one that does
// while c is on.
function clipWithSubject(c, reel, t) {
  const away = (x) => Math.max(x.start - t, t - clipEnd(x) + frameDur() / 2, 0);
  const all = tl.clips.filter((x) => x !== c && showsSubject(x, reel) && overlap(x, c));
  return all.reduce((best, x) => (!best || away(x) < away(best) ? x : best), null);
}

// The part of its picture that clip c shows at time t if it has Reframe (reframe/camera.js).
function cameraOn(c, t, [w, h], frame) {
  const e = clipEffects(c, 'video').find((x) => EFFECT_BY_TYPE.get(x.type).reframes);
  const time = pictureTime(c, t);
  if (!e) return null;
  const p = paramsAt(e, time);
  return cameraAt({ ...p, track: steadiedTrack(p.track, steadyOn(c, time)) }, time, { w, h }, frame);
}

// Where the subject is at time t, for a text or shape c with the values p: { x, y } in
// project pixels from the middle of the frame, and { size }. null if it isn't there.
function subjectAt(c, p, t) {
  const reel = reelShelf.get(p.reel);
  const on = reel && clipWithSubject(c, reel.id, t);
  if (!on) return null;
  const at = Math.max(on.start, Math.min(clipEnd(on) - frameDur() / 2, t)); // held at its ends
  const path = steadiedPath(subjectPath(reel), reel, steadyOn(on, pictureTime(on, at)));
  if (!path.length) return null;
  const fps = reel.rate[0] / reel.rate[1];
  const i = reelPlace(reel, shownTime(on, srcTime(on, at))) - reel.first;
  const place = placeBetween(path, i, ((p.steady ?? 0) / 100) * fps);
  const frame = unitFrame(project);
  const part = fittedPart({ w: reel.shape[0], h: reel.shape[1] }, frame);
  const placed = clipPlacement(on, at);
  const camera = cameraOn(on, at, reel.shape, frame);
  if (camera) {
    [place.x, place.y] = [(place.x - camera.x) / camera.w, (place.y - camera.y) / camera.h];
    place.size /= camera.w * part.w; // as sizes are for a picture that fits the frame
    [part.w, part.h] = [1, 1];
  }
  const onLayer = [0.5 + (place.x - 0.5) * part.w, 0.5 + (place.y - 0.5) * part.h];
  const [x, y] = pictureToFrame(placed, onLayer, frame.w, frame.h);
  return { x: (x - 0.5) * frame.w, y: (y - 0.5) * frame.h, size: (place.size * placed.scale) / 100 };
}

// How text or shape c is moved and resized at time t: what is at p goes to p * scale + x, y.
function carryOf(c, t) {
  const p = paramsAt(madeEffect(c), mediaTime(c, t));
  const now = p.reel && p.stuckAt ? subjectAt(c, p, t) : null;
  if (!now) return NOT_CARRIED;
  const { x, y, size } = p.stuckAt;
  const scale = p.grows === 'along' ? Math.max(GROWS.least, Math.min(GROWS.most, now.size / size)) : 1;
  return { x: now.x - x * scale, y: now.y - y * scale, scale };
}

// ---------- Sticking and letting go ----------

// The clips under c that show the same video as `on`, near the part of it that shows there:
// what is left of it after cutting pieces out. Each with its frames, [first, end).
function piecesUnder(c, on) {
  const fps = mediaFps(on.m);
  const pieces = tl.clips
    .filter((x) => x.m === on.m && trackKind(x.track) === 'video' && (x === on || overlap(x, c)))
    .map((x) => {
      const span = mediaSpan(x, Math.max(x.start, c.start), Math.min(clipEnd(x), clipEnd(c)));
      return { clip: x, frames: framesShown(...span, fps, mediaLength(on.m)) };
    })
    .sort((a, b) => a.frames[0] - b.frames[0]);
  const groups = [];
  let end = -Infinity;
  for (const piece of pieces) {
    if (piece.frames[0] - end > PIECES_GAP * fps) groups.push([]);
    groups[groups.length - 1].push(piece);
    end = Math.max(end, piece.frames[1]);
  }
  return groups.find((group) => group.some((piece) => piece.clip === on));
}

// The frames of on's video to follow its subject through, for c.
function framesUnder(c, on) {
  if (isStill(on.m)) return [0, 1];
  const frames = piecesUnder(c, on).map((piece) => piece.frames);
  return [frames[0][0], Math.max(...frames.map(([, end]) => end))];
}

// Sticks c to the subject of `reel`, picked on the clip `on`. It stays where it is at time t.
function stickOn(c, id, reel, on, t) {
  const before = carryOf(c, t);
  for (const { clip } of piecesUnder(c, on))
    if (!showsSubject(clip, reel.id)) clip.followed = [...(clip.followed || []), reel.id];
  const now = subjectAt(c, { ...paramsAt(effectOf(c, id), mediaTime(c, t)), reel: reel.id }, t);
  const stuckAt = now && {
    x: (now.x - before.x) / before.scale,
    y: (now.y - before.y) / before.scale,
    size: now.size / before.scale,
  };
  c.effects = withParam(withParam(c.effects, id, 'stuckAt', stuckAt), id, 'reel', reel.id);
}

// Text or shape c's effects with it stuck to nothing, resting where it is at time t.
function letGo(c, t) {
  const { x, y, scale } = carryOf(c, t);
  const { frame } = EFFECT_BY_TYPE.get(madeEffect(c).type);
  const sizes = [frame.w, frame.h, frame.size, 'line', 'soft', 'backRoom'];
  const rested = (key, v) => {
    if (key === frame.x) return v * scale + x;
    if (key === frame.y) return v * scale + y;
    return sizes.includes(key) ? v * scale : v;
  };
  return c.effects.map((e) => {
    if (!isLayerKind(e)) return e;
    const params = Object.fromEntries(Object.entries(e.params).map(([key, v]) => [key, rested(key, v)]));
    const loose = { ...e, params: { ...params, reel: '', stuckAt: null } };
    if (!e.keys) return loose;
    const keys = Object.entries(e.keys).map(([key, list]) => [key, list.map((k) => ({ ...k, v: rested(key, k.v) }))]);
    return { ...loose, keys: Object.fromEntries(keys) };
  });
}
