'use strict';
// Isolating a subject: keeps what a reel (subject/reel.js) outlines and makes the rest
// see-through, or blurs or colors it, or the other way around. How these are written:
// catalog.js.
//
// The outline is coarser than the picture, so its edge is a few pixels off and would leave a
// rim of background. The passes find the real edge in the picture's colors:
//   COVERED   the outline as it is
//   (blurred) which says how near its edge a place is
//   MATTE     near the edge, a pixel goes with the side whose colors it has
//   EDGE      grows and softens that; saved for the last pass
//   REST      what isn't kept, blurred
//   TOGETHER  what is kept, without the background's color in its edge, over the rest
// They all pass on how much of a pixel is the subject in alpha.

const CELL = 'max(uRes.x, uRes.y) / 256.0'; // pixels for one cell of the outline

const COVERED_PASS = {
  body: `uniform float uShape;
  void main() { // the video may be narrower or lower than the frame
    float frame = uRes.x / uRes.y;
    vec2 part = uShape > frame ? vec2(1.0, frame / uShape) : vec2(uShape / frame, 1.0);
    float level = uShape == 0.0 ? 1.0 : tableAt(vec3((uv - 0.5) / part + 0.5, 0.0)).r;
    o = vec4(smoothstep(0.42, 0.58, level));
  }`,
  save: true,
};

// F and B are the colors of the subject and the background around here: averages of places
// well inside and well outside, where those most like this pixel count most.
const MATTE_PASS = {
  body: `void main() {
    float near = texture(T, uv).a, plain = texture(S, uv).a;
    o = vec4(plain);
    if (near < 0.04 || near > 0.96 || u_snap == 0.0) return;
    vec2 px = 1.0 / uRes, gap = ${CELL} / uRes;
    vec3 here = un(texture(O, uv)) * 0.4 + 0.15 * (un(texture(O, uv + vec2(px.x, 0))) + un(texture(O, uv - vec2(px.x, 0)))
      + un(texture(O, uv + vec2(0, px.y))) + un(texture(O, uv - vec2(0, px.y))));
    vec4 F = vec4(0.0), B = vec4(0.0);
    float someF = 0.0, someB = 0.0;
    for (int y = -4; y <= 4; y++) for (int x = -4; x <= 4; x++) {
      vec2 at = vec2(x, y), p = uv + at * gap;
      float side = texture(T, p).a, w = exp(-dot(at, at) / 9.0);
      vec3 c = un(texture(O, p)), d = c - here;
      float alike = exp(-dot(d, d) * 30.0) + 0.002;
      float inF = smoothstep(0.8, 0.97, side) * w, inB = smoothstep(0.2, 0.03, side) * w;
      F += vec4(c, 1.0) * inF * alike;
      B += vec4(c, 1.0) * inB * alike;
      someF += inF;
      someB += inB;
    }
    if (someF < 0.05 || someB < 0.05) return; // too thin to tell
    vec3 b = B.rgb / B.a, d = F.rgb / F.a - b;
    float apart = dot(d, d), sure = smoothstep(0.004, 0.04, apart);
    float m = smoothstep(0.12, 0.88, clamp(dot(here - b, d) / max(apart, 1e-4), 0.0, 1.0));
    m = clamp(m + (near - 0.5) * mix(0.8, 0.2, smoothstep(0.02, 0.15, apart)), 0.0, 1.0);
    o = vec4(mix(plain, m, sure * u_snap / 100.0));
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
    o = vec4(u_keep == 1.0 ? 1.0 - m : m);
  }`,
  save: true,
};

const REST = { none: 0, blur: 1, gray: 2, color: 3 }; // the order of u_rest's choices
const REST_PASS = {
  body: `void main() { o = u_rest == ${REST.none}.0 ? vec4(0.0) : texture(O, uv) * (1.0 - texture(S, uv).a); }`,
};
const REST_BLUR = `(u_rest == ${REST.blur}.0 ? u_restBlur * uPx : 0.0)`;

const TOGETHER_PASS = {
  body: `vec3 cleaned(vec4 c, float m) { // c without the color that shines in from the other side
    vec2 gap = ${CELL} * 0.75 / uRes;
    vec4 kept = vec4(0.0), other = vec4(0.0);
    for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
      vec2 at = vec2(x, y), p = uv + at * gap;
      float side = texture(S, p).a, w = exp(-dot(at, at) / 7.0);
      vec4 there = vec4(un(texture(O, p)), 1.0);
      kept += there * smoothstep(0.9, 1.0, side) * w;
      other += there * smoothstep(0.1, 0.0, side) * w;
    }
    if (kept.a < 0.01 || other.a < 0.01) return un(c);
    vec3 shine = (1.0 - m) * (kept.rgb / kept.a - other.rgb / other.a);
    return clamp(un(c) + shine * u_clean / 100.0, 0.0, 1.0);
  }
  void main() {
    float m = texture(S, uv).a;
    vec4 c = texture(O, uv), rest = texture(T, uv);
    if (m > 0.002 && m < 0.998 && u_clean > 0.0) c.rgb = cleaned(c, m) * c.a;
    float there = min(c.a, 1.0 - m);
    vec3 under = un(rest);
    if (u_rest == ${REST.gray}.0) under = vec3(lum(under)) * (1.0 - u_restDark / 100.0);
    if (u_rest == ${REST.blur}.0) under *= 1.0 - u_restDark / 100.0;
    if (u_rest == ${REST.color}.0) under = u_restColor;
    o = c * m + (u_rest == ${REST.none}.0 ? vec4(0.0) : vec4(under, 1.0) * there);
  }`,
};

const restIs =
  (...kinds) =>
  (now) =>
    kinds.includes(now.rest);

const ISOLATE_EFFECT = {
  type: 'isolate',
  kind: 'video',
  group: 'Frame',
  name: 'Isolate',
  about: 'Keep only a person or a thing, and hide, blur or color everything around it',
  words: 'mask cut out background remove subject person object track follow key blur portrait',
  single: true,
  cuts: true,
  early: true,
  face: 'subject',
  demo: { reel: 'sample' },
  needsMedia: true,
  setUp: (c, id) => pickSubject(c, id),
  picksWhat: 'to keep',
  followedHint: 'Isolated. Put something on the track below it',
  params: [
    { key: 'reel', label: 'Subject', type: 'reel', v: '', keep: true, onFace: true },
    pick('keep', 'Keep', 'in', [
      ['in', 'The subject'],
      ['out', 'Everything else'],
    ]),
    pick('rest', 'The rest', 'none', [
      ['none', 'See-through'],
      ['blur', 'Blurred'],
      ['gray', 'Black and white'],
      ['color', 'One color'],
    ]),
    num('restBlur', 'Blur', 30, [0, 150], 'px', { shown: restIs('blur') }),
    num('restDark', 'Darken', 0, [0, 100], '%', { shown: restIs('blur', 'gray') }),
    { ...color('restColor', 'Color', '#13131d'), shown: restIs('color') },
    num('soft', 'Soft edge', 0, [0, 100], 'px'),
    num('grow', 'Grow or shrink', 0, [-40, 40], 'px'),
    num('snap', 'Follow fine edges', 100, [0, 100], '%'),
    num('clean', 'Clean the edge', 90, [0, 100], '%'),
  ],
  table: ({ reel }, t) => outlineTable(reel, t),
  passes: [
    COVERED_PASS,
    ...blurBoth(`${CELL} * 1.7`),
    MATTE_PASS,
    ...blurBoth(EDGE_BLUR),
    EDGE_PASS,
    REST_PASS,
    ...blurBoth(REST_BLUR),
    TOGETHER_PASS,
  ],
};
