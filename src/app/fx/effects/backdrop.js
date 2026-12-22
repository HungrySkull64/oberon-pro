'use strict';
// A small picture framed over a big blurred copy of itself.
// How these are written: catalog.js and glsl.js.

const BACKDROP_EFFECTS = [
  {
    type: 'backdrop',
    kind: 'video',
    group: 'Frame',
    name: 'Blurred Backdrop',
    about: 'The picture over a big, soft copy of itself',
    single: true,
    demo: { size: 70 },
    params: [
      num('size', 'Picture size', 87, [10, 200], '%', { step: 0.5 }),
      num('zoom', 'Backdrop size', 108, [100, 500], '%', { step: 1 }),
      num('blur', 'Blur', 60, [0, 200], 'px'),
      num('dark', 'Dark edges', 45, [0, 100], '%'),
    ],
    passes: [
      { body: `void main() { o = texture(T, (uv - 0.5) * 100.0 / u_zoom + 0.5); }` },
      ...blurBoth('u_blur * uPx'),
      {
        body: `void main() {
      vec2 edge = min(uv, 1.0 - uv) * uRes / uPx;
      vec2 lit = smoothstep(0.0, 130.0, edge);
      float k = 1.0 - u_dark / 100.0 * (1.0 - lit.x * lit.y);
      vec4 back = texture(T, uv), front = inside(O, (uv - 0.5) * 100.0 / u_size + 0.5);
      o = front + vec4(back.rgb * k, back.a) * (1.0 - front.a);
    }`,
      },
    ],
  },
];
