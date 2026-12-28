'use strict';
// Blurring a subject so nobody can tell who or what it is: an oval or a box that follows it
// (subject/path.js), blurred, in squares or in one color. How these are written: catalog.js.

const COVER_STEADY = 0.07; // seconds to each side that its place is evened out over

// The place of the oval or box at media time t: its middle and half its size, 0 to 1 over
// the frame. Half a size of 0 covers nothing.
function coverPlace({ reel: id }, t) {
  if (id === 'sample') return { uMiddle: [0.325, 0.6], uHalf: [0.1, 0.17] }; // the little boat in the library's sample scene
  const reel = reelShelf.get(id);
  const path = reel ? subjectPath(reel) : [];
  if (!path.length) return { uMiddle: [0, 0], uHalf: [0, 0] };
  const { box } = placeBetween(path, reelPlace(reel, t) - reel.first, (COVER_STEADY * reel.rate[0]) / reel.rate[1]);
  const [left, top, right, bottom] = box;
  const part = fittedPart({ w: reel.shape[0], h: reel.shape[1] }, unitFrame(project));
  return {
    uMiddle: [0.5 + ((left + right) / 2 - 0.5) * part.w, 0.5 + ((top + bottom) / 2 - 0.5) * part.h],
    uHalf: [((right - left) / 2) * part.w, ((bottom - top) / 2) * part.h],
  };
}

const coverIs =
  (...ways) =>
  (now) =>
    ways.includes(now.how);

const COVER_EFFECT = {
  type: 'cover',
  kind: 'video',
  group: 'Blur & Glow',
  name: 'Blur a subject',
  about: 'Hide a face, a number plate or anything else, wherever it goes',
  words: 'censor anonymous privacy pixelate mosaic squares cover person object track follow',
  early: true,
  face: 'subject',
  demo: { reel: 'sample', size: 60, how: 'squares' },
  needsMedia: true,
  setUp: (c, id) => pickSubject(c, id),
  picksWhat: 'to blur',
  followedHint: 'It stays blurred wherever it goes. Play it through once to be sure',
  params: [
    { key: 'reel', label: 'Subject', type: 'reel', v: '', keep: true, onFace: true },
    pick('how', 'Hide it with', 'blur', [
      ['blur', 'Blur'],
      ['squares', 'Squares'],
      ['color', 'One color'],
    ]),
    num('size', 'Strength', 70, [5, 200], 'px', { shown: coverIs('blur', 'squares') }),
    { ...color('tone', 'Color', '#0b0b12'), shown: coverIs('color') },
    pick('shape', 'Shape', 'oval', [
      ['oval', 'Oval'],
      ['box', 'Box'],
    ]),
    num('room', 'Room around', 25, [0, 100], '%'),
    num('soft', 'Soft edge', 15, [0, 100], '%'),
  ],
  values: coverPlace,
  passes: [
    {
      mip: true,
      body: `void main() {
        vec2 cell = vec2(u_size * uPx) / uRes;
        o = u_how == 1.0 ? textureLod(T, (floor(uv / cell) + 0.5) * cell, log2(max(u_size * uPx, 1.0))) : texture(T, uv);
      }`,
    },
    ...blurBoth('(u_how == 0.0 ? u_size * uPx : 0.0)'),
    {
      // The soft edge lies outside the shape, so all of the subject is hidden.
      body: `uniform vec2 uMiddle, uHalf;
      void main() {
        o = texture(O, uv);
        if (uHalf.x <= 0.0) return;
        vec2 d = abs(uv - uMiddle) / (uHalf * (1.0 + u_room / 100.0));
        float away = u_shape == 0.0 ? length(d) : max(d.x, d.y);
        float m = 1.0 - smoothstep(1.0, 1.0 + max(u_soft / 100.0, 0.01), away);
        o = mix(o, u_how == 2.0 ? vec4(u_tone, 1.0) * o.a : texture(T, uv), m);
      }`,
    },
  ],
};
