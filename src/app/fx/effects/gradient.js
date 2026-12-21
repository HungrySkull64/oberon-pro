'use strict';
// Gradients, color splitting, and cutting a color out.
// How these are written: catalog.js and glsl.js.

const GRADIENT_EFFECTS = [
  {
    type: 'gradmap',
    kind: 'video',
    group: 'Gradients',
    name: 'Gradient Map',
    about: 'Repaint dark to bright with three colors',
    params: [
      color('dark', 'Dark', '#0b0b2e'),
      color('mid', 'Middle', '#8b7cff'),
      color('bright', 'Bright', '#d8fff6'),
      num('amount', 'Amount', 100, [0, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s); float l = clamp(lum(c), 0.0, 1.0);
      vec3 g = l < 0.5 ? mix(u_dark, u_mid, l * 2.0) : mix(u_mid, u_bright, l * 2.0 - 1.0);
      o = re(mix(c, g, u_amount / 100.0), s.a);
    }`,
      },
    ],
  },

  {
    type: 'gradwash',
    kind: 'video',
    group: 'Gradients',
    name: 'Gradient Wash',
    about: 'Lay a two-color gradient over the picture',
    params: [
      color('from', 'From', '#8b7cff'),
      color('to', 'To', '#3ee6c8'),
      num('angle', 'Angle', 45, [-180, 180], '°'),
      pick('mode', 'Mix', 'screen', [
        ['normal', 'Normal'],
        ['screen', 'Screen'],
        ['multiply', 'Multiply'],
        ['overlay', 'Overlay'],
        ['color', 'Color'],
      ]),
      num('amount', 'Amount', 55, [0, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s);
      vec2 d = turn(vec2(1, 0), u_angle);
      float p = dot((uv - 0.5) * uRes, d) / (abs(d.x) * uRes.x + abs(d.y) * uRes.y) + 0.5;
      vec3 g = mix(u_from, u_to, smoothstep(0.0, 1.0, p)), m = g;
      if (u_mode == 1.0) m = screened(c, g);
      if (u_mode == 2.0) m = c * g;
      if (u_mode == 3.0) m = mix(2.0 * c * g, 1.0 - 2.0 * (1.0 - c) * (1.0 - g), step(0.5, c));
      if (u_mode == 4.0) m = g + (lum(c) - lum(g));
      o = re(mix(c, m, u_amount / 100.0), s.a);
    }`,
      },
    ],
  },

  {
    type: 'split',
    kind: 'video',
    group: 'Chromatics',
    name: 'Color Split',
    about: 'Pull red and blue apart',
    demo: { amount: 60 },
    params: [num('amount', 'Distance', 14, [0, 120], 'px'), num('angle', 'Angle', 0, [-180, 180], '°')],
    passes: [
      {
        body: `void main() {
      vec2 d = turn(vec2(u_amount * uPx, 0.0), u_angle) / uRes;
      vec4 r = inside(T, uv - d), g = texture(T, uv), b = inside(T, uv + d);
      o = vec4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));
    }`,
      },
    ],
  },

  {
    type: 'prism',
    kind: 'video',
    group: 'Chromatics',
    name: 'Prism',
    about: 'Rainbow fringes that grow toward the edges',
    demo: { amount: 75 },
    params: [num('amount', 'Amount', 35, [0, 100], '%'), num('center', 'Clear center', 20, [0, 100], '%')],
    passes: [
      {
        body: `void main() {
      vec2 d = uv - 0.5;
      float edge = smoothstep(u_center / 100.0 * 0.7, 0.75, length(d));
      vec3 c = vec3(0.0), w = vec3(0.0); float a = 0.0;
      for (int i = 0; i < 16; i++) {
        float x = float(i) / 15.0;
        vec3 k = clamp(vec3(1.0 - abs(x - 0.15) * 2.6, 1.0 - abs(x - 0.5) * 2.6, 1.0 - abs(x - 0.85) * 2.6), 0.0, 1.0);
        vec4 s = texture(T, clamp(0.5 + d * (1.0 + (x - 0.5) * edge * u_amount / 100.0 * 0.6), 0.0, 1.0));
        c += s.rgb * k; w += k; a += s.a / 16.0;
      }
      c /= w;
      o = vec4(min(c, vec3(1.0)), max(a, max(c.r, max(c.g, c.b))));
    }`,
      },
    ],
  },

  {
    type: 'greenscreen',
    kind: 'video',
    group: 'Cut Out',
    name: 'Green Screen',
    about: 'Makes one color see-through, so the track below shows',
    demo: { screen: '#ffb487', range: 32, spill: 0 },
    params: [
      color('screen', 'Screen color', '#1fc742'),
      num('range', 'Range', 30, [0, 100], '%'),
      num('soft', 'Softness', 12, [0, 100], '%'),
      num('spill', 'Clean edges', 60, [0, 100], '%'),
      pick('view', 'Show', 'result', [
        ['result', 'Result'],
        ['matte', 'What is kept'],
      ]),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s);
      vec2 a = chroma(c), k = chroma(u_screen);
      float keep = smoothstep(u_range / 100.0 * 0.5, (u_range + u_soft) / 100.0 * 0.5 + 0.004, distance(a, k));
      vec2 dir = length(k) > 0.0 ? normalize(k) : vec2(0.0);
      float leaning = max(0.0, dot(a, dir)); // how far a pixel leans toward the screen's color
      vec3 lean = u_screen - lum(u_screen);
      c -= lean / max(length(k), 0.05) * leaning * u_spill / 100.0 * (1.0 - smoothstep(0.15, 0.6, distance(a, k)));
      if (u_view == 1.0) { o = vec4(vec3(keep * s.a), 1.0); return; }
      o = re(c, s.a * keep);
    }`,
      },
    ],
  },

  {
    type: 'lumacut',
    kind: 'video',
    group: 'Cut Out',
    name: 'Brightness Cut',
    about: 'Makes the dark or bright parts see-through',
    demo: { level: 60 },
    params: [
      pick('part', 'Remove', 'dark', [
        ['dark', 'Dark parts'],
        ['bright', 'Bright parts'],
      ]),
      num('level', 'Up to', 30, [0, 100], '%'),
      num('soft', 'Softness', 15, [0, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      float w = u_soft / 200.0 + 0.002, m = smoothstep(u_level / 100.0 - w, u_level / 100.0 + w, lum(un(s)));
      o = s * (u_part == 0.0 ? m : 1.0 - m);
    }`,
      },
    ],
  },
];
