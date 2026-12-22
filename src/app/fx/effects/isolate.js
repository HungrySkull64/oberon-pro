'use strict';
// Isolating a subject: keeps what a reel (subject/reel.js) outlines and makes the rest
// see-through, or the other way around. How these are written: catalog.js.

// The outline is coarser than the picture. Near its edge, each pixel goes with the
// places around it that have its color, which brings back hair and fingers.
const OUTLINE_PASS = {
  body: `uniform float uShape;
  float covered(vec2 p) { // p in the frame; the video may be narrower or lower than it
    float frame = uRes.x / uRes.y;
    vec2 part = uShape > frame ? vec2(1.0, frame / uShape) : vec2(uShape / frame, 1.0);
    return tableAt(vec3((p - 0.5) / part + 0.5, 0.0)).r;
  }
  void main() {
    if (uShape == 0.0) { o = vec4(1.0); return; }
    float plain = smoothstep(0.42, 0.58, covered(uv)), snapped = 0.0, all = 0.0;
    vec3 here = un(texture(T, uv));
    vec2 gap = max(uRes.x, uRes.y) / 256.0 * 0.8 / uRes;
    for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
      vec2 at = vec2(x, y), p = uv + at * gap;
      vec3 d = un(texture(T, p)) - here;
      float w = exp(-dot(at, at) / 6.0 - dot(d, d) * 90.0);
      snapped += smoothstep(0.42, 0.58, covered(p)) * w;
      all += w;
    }
    snapped = smoothstep(0.2, 0.8, snapped / all);
    o = vec4(mix(plain, snapped, u_snap / 100.0));
  }`,
};

// Moves the edge by u_grow and spreads it over u_soft. The outline arrives blurred by
// EDGE_BLUR, so how covered a place is says how far it is from the edge.
const EDGE_BLUR = '(u_soft + 2.0 * abs(u_grow)) * uPx';
const EDGE_PASS = {
  body: `void main() {
    float m = texture(T, uv).a, reach = u_soft + 2.0 * abs(u_grow);
    if (reach * uPx >= 0.3) {
      float spread = 0.45 * reach;
      float edge = 1.0 / (1.0 + exp(1.7 * u_grow / spread));
      float room = min(edge, 1.0 - edge);
      float wide = max(room * u_soft / reach, min(room, 0.4 / (spread * uPx)));
      m = smoothstep(edge - wide, edge + wide, m);
    }
    o = texture(O, uv) * (u_keep == 1.0 ? 1.0 - m : m);
  }`,
};

const ISOLATE_EFFECT = {
  type: 'isolate',
  kind: 'video',
  group: 'Frame',
  name: 'Isolate',
  about: 'Keep only a person or a thing, and make everything around it see-through',
  words: 'mask cut out background remove subject person object track follow key',
  single: true,
  cuts: true,
  early: true,
  face: 'subject',
  demo: { reel: 'sample' },
  needsMedia: true,
  setUp: (c, id) => pickSubject(c, id),
  params: [
    { key: 'reel', label: 'Subject', type: 'reel', v: '', keep: true, onFace: true },
    pick('keep', 'Keep', 'in', [
      ['in', 'The subject'],
      ['out', 'Everything else'],
    ]),
    num('soft', 'Soft edge', 0, [0, 100], 'px'),
    num('grow', 'Grow or shrink', 0, [-40, 40], 'px'),
    num('snap', 'Follow fine edges', 70, [0, 100], '%'),
  ],
  table: ({ reel }, t) => outlineTable(reel, t),
  passes: [OUTLINE_PASS, ...blurBoth(EDGE_BLUR), EDGE_PASS],
};
