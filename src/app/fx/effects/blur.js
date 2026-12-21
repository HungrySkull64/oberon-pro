'use strict';
// Blur, glow and sharpness.
// How these are written: catalog.js and glsl.js.

const BLUR_EFFECTS = [
  {
    type: 'blur',
    kind: 'video',
    group: 'Blur & Glow',
    name: 'Blur',
    about: 'Soft focus',
    demo: { radius: 60 },
    params: [num('radius', 'Radius', 20, [0, 200], 'px')],
    passes: blurBoth('u_radius * uPx'),
  },

  {
    type: 'motionblur',
    kind: 'video',
    group: 'Blur & Glow',
    name: 'Streak Blur',
    about: 'Smear in one direction',
    demo: { length: 220 },
    params: [num('length', 'Length', 80, [0, 400], 'px'), num('angle', 'Angle', 0, [-180, 180], '°')],
    passes: [
      {
        mip: true,
        body: `void main() {
      float len = u_length * uPx, lod = max(0.0, log2(len / 40.0));
      vec2 d = turn(vec2(len, 0.0), u_angle) / uRes;
      vec4 c = vec4(0.0);
      for (int i = 0; i < 40; i++) c += textureLod(T, uv + d * ((float(i) + 0.5) / 40.0 - 0.5), lod);
      o = c / 40.0;
    }`,
      },
    ],
  },

  {
    type: 'glow',
    kind: 'video',
    group: 'Blur & Glow',
    name: 'Glow',
    about: 'Bright parts spill light',
    demo: { amount: 120, radius: 90 },
    params: [
      num('amount', 'Amount', 60, [0, 200], '%'),
      num('radius', 'Spread', 50, [0, 200], 'px'),
      num('from', 'Starts at', 55, [0, 100], '%'),
      color('tone', 'Tone', '#ffffff'),
    ],
    passes: [
      {
        body: `void main() { vec4 s = texture(T, uv); float l = lum(s.rgb), f = u_from / 100.0;
      o = vec4(s.rgb * smoothstep(f - 0.1, f + 0.25, l), s.a); }`,
      },
      ...blurBoth('u_radius * uPx'),
      {
        body: `void main() {
        vec4 s = texture(O, uv);
        vec3 g = texture(T, uv).rgb * u_tone * u_amount / 100.0 * 1.6;
        vec3 c = screened(clamp(s.rgb, 0.0, 1.0), clamp(g, 0.0, 1.0));
        o = vec4(c, max(s.a, max(c.r, max(c.g, c.b))));
      }`,
      },
    ],
  },

  {
    type: 'sharpen',
    kind: 'video',
    group: 'Blur & Glow',
    name: 'Sharpen',
    about: 'Crisper detail',
    demo: { amount: 250, radius: 14 },
    params: [num('amount', 'Amount', 60, [0, 300], '%'), num('radius', 'Radius', 2, [0.5, 20], 'px')],
    passes: [
      ...blurBoth('u_radius * uPx'),
      {
        body: `void main() {
      vec4 s = texture(O, uv);
      o = vec4(clamp(s.rgb + (s.rgb - texture(T, uv).rgb) * u_amount / 100.0, 0.0, s.a), s.a);
    }`,
      },
    ],
  },

  {
    type: 'zoomblur',
    kind: 'video',
    group: 'Blur & Glow',
    name: 'Rush',
    about: 'Streaks out from a point, or spins around it',
    demo: { amount: 45 },
    params: [
      num('amount', 'Zoom', 25, [-100, 100], '%'),
      num('spin', 'Spin', 0, [-90, 90], '°'),
      num('x', 'Center across', 50, [0, 100], '%', { soft: true }),
      num('y', 'Center down', 50, [0, 100], '%', { soft: true }),
      num('clear', 'Clear center', 0, [0, 100], '%'),
    ],
    passes: [
      {
        mip: true,
        body: `void main() {
      vec2 c = vec2(u_x, u_y) / 100.0, d = (uv - c) * uRes;
      float k = smoothstep(u_clear / 100.0 * 0.8, u_clear / 100.0 * 0.8 + 0.25, length(d) / uRes.y
        + (u_clear == 0.0 ? 1.0 : 0.0));
      float len = length(d) * (abs(u_amount) / 100.0 + radians(abs(u_spin))) * k, lod = max(0.0, log2(len / 48.0));
      vec4 s = vec4(0.0);
      for (int i = 0; i < 48; i++) {
        float x = ((float(i) + 0.5) / 48.0 - 0.5) * k;
        s += textureLod(T, mirrored(c + turn(d * (1.0 + x * u_amount / 100.0), x * u_spin) / uRes), lod);
      }
      o = s / 48.0;
    }`,
      },
    ],
  },

  {
    type: 'lensblur',
    kind: 'video',
    group: 'Blur & Glow',
    name: 'Lens Blur',
    about: 'Out of focus like a real lens, with glowing discs',
    demo: { radius: 70, glow: 100 },
    params: [
      num('radius', 'Radius', 24, [0, 120], 'px'),
      num('sides', 'Blades', 0, [0, 8], '', { step: 0.05, whole: true }),
      num('turn', 'Blade angle', 0, [-180, 180], '°'),
      num('glow', 'Highlights', 50, [0, 200], '%'),
    ],
    passes: [
      {
        mip: true,
        body: `void main() {
      float r = u_radius * uPx, w = 0.0, lod = max(0.0, log2(r / 10.0));
      vec4 c = vec4(0.0);
      for (int i = 0; i < 120; i++) { // points spread evenly over the opening of the lens
        float a = float(i) * 2.399963, q = sqrt((float(i) + 0.5) / 120.0);
        if (u_sides > 2.5) { float wedge = 2.0 * PI / u_sides;
        q *= cos(wedge * 0.5) / cos(mod(a, wedge) - wedge * 0.5); }
        vec4 s = textureLod(T, mirrored(uv + turn(vec2(cos(a), sin(a)) * q * r, u_turn) / uRes), lod);
        float k = 1.0 + u_glow / 100.0 * 12.0 * pow(lum(s.rgb), 6.0);
        c += s * k; w += k;
      }
      o = c / w;
    }`,
      },
    ],
  },

  {
    type: 'miniature',
    kind: 'video',
    group: 'Blur & Glow',
    name: 'Miniature',
    about: 'A sharp band with soft focus around it, like a tiny model',
    demo: { radius: 70 },
    params: [
      num('radius', 'Blur', 36, [0, 200], 'px'),
      num('at', 'Band position', 55, [0, 100], '%'),
      num('width', 'Band width', 18, [0, 100], '%'),
      num('soft', 'Falloff', 30, [1, 100], '%'),
      num('angle', 'Angle', 0, [-180, 180], '°'),
      num('punch', 'Color', 25, [0, 100], '%'),
    ],
    passes: ['vec2(1, 0)', 'vec2(0, 1)'].map((dir) => ({
      mip: true,
      body: `void main() {
      float away = abs(turn((uv - vec2(0.5, u_at / 100.0)) * uRes / uRes.y, -u_angle).y) - u_width / 200.0;
      float gap = u_radius * uPx * smoothstep(0.0, u_soft / 100.0, away) / 10.0, w = 0.0;
      vec4 c = vec4(0.0);
      for (int i = -14; i <= 14; i++) {
        float x = float(i) / 7.0, g = exp(-x * x * 1.2);
        c += textureLod(T, uv + ${dir} * float(i) * gap / uRes, max(0.0, log2(max(gap, 1.0)))) * g; w += g;
      }
      c /= w;
      float l = lum(c.rgb);
      o = vec4(clamp(l + (c.rgb - l) * (1.0 + u_punch / 200.0), 0.0, c.a), c.a);
    }`,
    })),
  },
];
