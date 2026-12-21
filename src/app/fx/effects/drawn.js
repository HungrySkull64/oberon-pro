'use strict';
// Textures that redraw the picture: in dots, lights, ink and paint.
// How these are written: catalog.js and glsl.js.

const DRAWN_EFFECTS = [
  {
    type: 'halftone',
    kind: 'video',
    group: 'Texture',
    name: 'Halftone',
    about: 'Printed dots, lines or a comic-book look',
    demo: { size: 60 },
    params: [
      pick('shape', 'Shape', 'dots', [
        ['dots', 'Dots'],
        ['lines', 'Lines'],
        ['cross', 'Crosshatch'],
      ]),
      num('size', 'Size', 12, [3, 100], 'px'),
      num('angle', 'Angle', 30, [-180, 180], '°'),
      num('contrast', 'Contrast', 50, [0, 100], '%'),
      pick('ink', 'Ink', 'print', [
        ['print', 'Full color print'],
        ['photo', 'Picture colors'],
        ['two', 'Two colors'],
      ]),
      color('dark', 'Ink color', '#0b0b12'),
      color('paper', 'Paper', '#f4f1e8'),
    ],
    passes: [
      {
        mip: true,
        body: `
    float ink(float want, float deg) {
      vec2 p = turn(uv * uRes / uPx, deg) / u_size * PI;
      float v = u_shape == 0.0 ? 0.5 + 0.25 * (cos(p.x * 2.0) + cos(p.y * 2.0)) : 0.5 + 0.5 * cos(p.y * 2.0);
      if (u_shape == 2.0) v = max(v, want > 0.55 ? 0.5 + 0.5 * cos(p.x * 2.0) : 0.0);
      float w = mix(0.4, 0.06, u_contrast / 100.0);
      return smoothstep(-w, w, v - (1.0 - want));
    }
    void main() {
      vec4 s = textureLod(T, uv, max(0.0, log2(u_size * uPx * 0.5)));
      vec3 c = un(s);
      float a = texture(T, uv).a;
      if (u_ink == 0.0) { // cyan, magenta, yellow and black, each at its own angle
        float k = 1.0 - max(max(c.r, c.g), c.b);
        vec3 cmy = (1.0 - c - k) / max(1.0 - k, 0.001);
        vec3 p = u_paper * (1.0 - vec3(ink(cmy.r, u_angle + 15.0), ink(cmy.g, u_angle + 75.0), ink(cmy.b, u_angle)));
        o = re(mix(p, u_dark, ink(k, u_angle + 45.0)), a);
        return;
      }
      float d = ink(1.0 - lum(c), u_angle);
      o = re(u_ink == 1.0 ? mix(u_paper, c * 0.85, max(d, 0.0)) : mix(u_paper, u_dark, d), a);
    }`,
      },
    ],
  },
  {
    type: 'ledwall',
    kind: 'video',
    group: 'Texture',
    name: 'LED Wall',
    about: 'Glowing pixels up close, or an old TV tube',
    demo: { size: 60 },
    params: [
      num('size', 'Pixel size', 14, [3, 120], 'px'),
      num('gap', 'Gap', 30, [0, 90], '%'),
      pick('shape', 'Light', 'round', [
        ['round', 'Round'],
        ['square', 'Square'],
        ['rgb', 'Red, green, blue bars'],
      ]),
      num('bright', 'Brightness', 150, [50, 400], '%'),
      num('roll', 'Rolling line', 0, [0, 100], '%'),
    ],
    passes: [
      {
        mip: true,
        body: `void main() {
      vec2 g = uv * uRes / uPx / u_size, f = fract(g) - 0.5;
      vec4 s = textureLod(T, (floor(g) + 0.5) * u_size * uPx / uRes, max(0.0, log2(u_size * uPx) - 1.0));
      float r = 0.5 * (1.0 - u_gap / 100.0), e = 0.12;
      vec3 lamp = vec3(1.0 - smoothstep(r - e, r + e, length(f)));
      vec2 b = 1.0 - smoothstep(vec2(r - e), vec2(r + e), abs(f));
      if (u_shape == 1.0) lamp = vec3(b.x * b.y);
      if (u_shape == 2.0) lamp = (1.0 - smoothstep(vec3(r / 3.0 - 0.04), vec3(r / 3.0 + 0.06),
        abs(f.x - vec3(-0.33, 0.0, 0.33)))) * b.y * 1.6;
      float roll = 1.0 - u_roll / 100.0 * 0.6 * smoothstep(0.25, 0.0, abs(fract(uv.y - uTime * 0.3) - 0.5));
      o = vec4(min(s.rgb * lamp * u_bright / 100.0 * roll, vec3(1.0)), s.a);
    }`,
      },
    ],
  },
  {
    type: 'sketch',
    kind: 'video',
    group: 'Texture',
    name: 'Sketch',
    about: 'Pencil lines on paper',
    demo: { width: 8 },
    params: [
      num('strength', 'Lines', 100, [0, 300], '%'),
      num('width', 'Line width', 2, [0.5, 12], 'px'),
      num('shade', 'Shading', 50, [0, 100], '%'),
      num('tint', 'Keep color', 0, [0, 100], '%'),
      num('jitter', 'Wobble', 20, [0, 100], '%'),
      color('pencil', 'Pencil', '#22222c'),
      color('paper', 'Paper', '#f4f1e8'),
    ],
    passes: [
      {
        body: `
    float at(vec2 p) { return lum(un(texture(T, p))); }
    void main() {
      vec2 q = uv * uRes / uPx; float f = floor(uTime * 8.0);
      vec2 p = uv + (vec2(noise(q / 14.0 + f), noise(q / 14.0 + 50.0 - f)) - 0.5) * u_jitter / 100.0 * 10.0
        * uPx / uRes, e = max(u_width * uPx, 0.75) / uRes;
      float edge = length(vec2(at(p + vec2(e.x, 0)) - at(p - vec2(e.x, 0)),
        at(p + vec2(0, e.y)) - at(p - vec2(0, e.y))));
      float l = at(p), tooth = 0.6 + 0.8 * noise(q / 1.6);
      float hatch = smoothstep(0.35, 0.75, 0.5 + 0.5 * sin((q.x + q.y) * 0.9 + noise(q / 20.0) * 3.0))
        * smoothstep(0.65, 0.15, l);
      float ink = clamp((smoothstep(0.03, 0.3, edge) * u_strength / 100.0 + hatch * u_shade / 100.0) * tooth, 0.0, 1.0);
      vec4 s = texture(T, uv);
      o = re(mix(mix(u_paper, un(s), u_tint / 100.0), u_pencil, ink), s.a);
    }`,
      },
    ],
  },
  {
    type: 'paint',
    kind: 'video',
    group: 'Texture',
    name: 'Paint',
    about: 'Smooth brush strokes like an oil painting',
    demo: { size: 50 },
    params: [
      num('size', 'Brush', 8, [1, 60], 'px'),
      num('color', 'Color', 120, [0, 300], '%'),
      num('canvas', 'Canvas', 20, [0, 100], '%'),
    ],
    passes: [
      {
        body: `void main() { // of four corners around the pixel, keep the calmest one
      float gap = u_size * uPx / 5.0, best = 1e9; vec4 pickd = vec4(0.0);
      for (int k = 0; k < 4; k++) {
        vec2 side = vec2(k % 2 == 0 ? -1.0 : 1.0, k < 2 ? -1.0 : 1.0); vec4 sum = vec4(0.0); vec3 sq = vec3(0.0);
        for (int y = 0; y < 6; y++) for (int x = 0; x < 6;
        x++) { vec4 s = texture(T, uv + side * vec2(x, y) * gap / uRes); sum += s; sq += s.rgb * s.rgb; }
        sum /= 36.0; vec3 v = abs(sq / 36.0 - sum.rgb * sum.rgb); float calm = v.r + v.g + v.b;
        if (calm < best) { best = calm; pickd = sum; }
      }
      vec3 c = un(pickd); float l = lum(c);
      vec2 q = uv * uRes / uPx / 2.5;
      c = l + (c - l) * u_color / 100.0 + (0.5 * sin(q.x * PI) * sin(q.y * PI) + noise(q * 0.7) - 0.5) * 0.15
        * u_canvas / 100.0;
      o = re(c, pickd.a);
    }`,
      },
    ],
  },
];
