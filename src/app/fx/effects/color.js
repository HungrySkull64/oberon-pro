'use strict';
// Color and light.
// How these are written: catalog.js and glsl.js.

const COLOR_EFFECTS = [
  {
    type: 'light',
    kind: 'video',
    group: 'Color',
    name: 'Light',
    about: 'Exposure, contrast, highlights and shadows',
    demo: { exposure: 0.5, contrast: 45 },
    params: [
      num('exposure', 'Exposure', 0, [-4, 4], 'EV'),
      num('contrast', 'Contrast', 0, [-100, 100]),
      num('highlights', 'Highlights', 0, [-100, 100]),
      num('shadows', 'Shadows', 0, [-100, 100]),
      num('whites', 'Whites', 0, [-100, 100]),
      num('blacks', 'Blacks', 0, [-100, 100]),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = pow(un(s), vec3(2.2)) * exp2(u_exposure);
      c = pow(c, vec3(1.0 / 2.2));
      float over = max(max(c.r, c.g), c.b); // roll bright parts off instead of clipping them flat
      if (over > 0.9 && u_exposure > 0.0) c *= (0.9 + 0.1 * (1.0 - exp(-(over - 0.9) * 10.0))) / over;
      float k = u_contrast / 100.0;
      c = k >= 0.0 ? mix(c, c * c * (3.0 - 2.0 * c), k) + (c - 0.5) * k * 0.25 : mix(c, vec3(0.5), -k * 0.75);
      float l = clamp(lum(c), 0.0, 1.0);
      float n = l + u_shadows / 100.0 * 1.6 * l * pow(1.0 - l, 3.0) + u_highlights / 100.0 * 1.6 * (1.0 - l) * l * l
        * l;
      c *= l > 0.001 ? n / l : 1.0;
      c += u_blacks / 100.0 * 0.25 * pow(1.0 - clamp(c, 0.0, 1.0), vec3(3.0)) + u_whites / 100.0 * 0.25
        * pow(clamp(c, 0.0, 1.0), vec3(3.0));
      o = re(c, s.a);
    }`,
      },
    ],
  },

  {
    type: 'color',
    kind: 'video',
    group: 'Color',
    name: 'Color',
    about: 'Warmth, tint, saturation and hue',
    demo: { warmth: 50, saturation: 50 },
    params: [
      num('warmth', 'Warmth', 0, [-100, 100]),
      num('tint', 'Tint', 0, [-100, 100]),
      num('vibrance', 'Vibrance', 0, [-100, 100]),
      num('saturation', 'Saturation', 0, [-100, 100]),
      num('hue', 'Hue', 0, [-180, 180], '°'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s);
      float before = lum(c), w = u_warmth / 100.0, t = u_tint / 100.0;
      c *= vec3(1.0 + 0.28 * w + 0.1 * t, 1.0 - 0.18 * t, 1.0 - 0.32 * w + 0.1 * t);
      c *= before / max(lum(c), 1e-4);
      c = spun(c, u_hue);
      float l = lum(c), sat = max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
      c = mix(vec3(l), c, max(0.0, 1.0 + u_saturation / 100.0));
      c = mix(vec3(l), c, max(0.0, 1.0 + u_vibrance / 100.0 * (1.0 - clamp(sat, 0.0, 1.0))));
      o = re(c, s.a);
    }`,
      },
    ],
  },

  {
    type: 'threetone',
    kind: 'video',
    group: 'Color',
    name: 'Three Tone',
    about: 'Push shadows, midtones and highlights toward their own colors',
    demo: { shadows: '#1f5f8f', highlights: '#e0a060' },
    params: [
      color('shadows', 'Shadows', '#808080'),
      color('mids', 'Midtones', '#808080'),
      color('highlights', 'Highlights', '#808080'),
      num('amount', 'Strength', 60, [0, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s);
      float l = clamp(lum(c), 0.0, 1.0), lo = pow(1.0 - l, 2.0), hi = l * l, mid = 1.0 - lo - hi;
      vec3 push = (u_shadows - lum(u_shadows)) * lo + (u_mids - lum(u_mids)) * mid
        + (u_highlights - lum(u_highlights)) * hi;
      float lift = (lum(u_shadows) - 0.502) * lo + (lum(u_mids) - 0.502) * mid + (lum(u_highlights) - 0.502) * hi;
      o = re(c + (push + lift * 0.5) * u_amount / 100.0, s.a);
    }`,
      },
    ],
  },

  {
    type: 'mono',
    kind: 'video',
    group: 'Color',
    name: 'Black & White',
    about: 'Choose how bright each color turns out',
    params: [
      num('amount', 'Amount', 100, [0, 100], '%'),
      num('reds', 'Reds', 0, [-100, 100]),
      num('greens', 'Greens', 0, [-100, 100]),
      num('blues', 'Blues', 0, [-100, 100]),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s), k = LUMA + vec3(u_reds, u_greens, u_blues) / 100.0 * 0.5;
      float g = lum(c) + dot(c - vec3(min(min(c.r, c.g), c.b)), k - LUMA);
      o = re(mix(c, vec3(g), u_amount / 100.0), s.a);
    }`,
      },
    ],
  },

  {
    type: 'invert',
    kind: 'video',
    group: 'Color',
    name: 'Invert',
    about: 'Turn colors inside out',
    params: [num('amount', 'Amount', 100, [0, 100], '%')],
    passes: [
      {
        body: `void main() { vec4 s = texture(T, uv); vec3 c = un(s);
    o = re(mix(c, 1.0 - c, u_amount / 100.0), s.a); }`,
      },
    ],
  },

  {
    type: 'levels',
    kind: 'video',
    group: 'Color',
    name: 'Levels',
    about: 'Set where black and white begin, and how bright the middle is',
    demo: { black: 25, white: 75 },
    params: [
      num('black', 'Black point', 0, [0, 100], '%'),
      num('white', 'White point', 100, [0, 100], '%'),
      num('mid', 'Middle', 1, [0.1, 4], '', { step: 0.01 }),
      num('low', 'Darkest', 0, [0, 100], '%'),
      num('high', 'Brightest', 100, [0, 100], '%'),
      pick('channel', 'Channel', 'all', [
        ['all', 'All'],
        ['red', 'Red'],
        ['green', 'Green'],
        ['blue', 'Blue'],
      ]),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s);
      vec3 x = clamp((c - u_black / 100.0) / max((u_white - u_black) / 100.0, 0.001), 0.0, 1.0);
      x = mix(vec3(u_low), vec3(u_high), pow(x, vec3(1.0 / u_mid))) / 100.0;
      vec3 only = u_channel == 0.0 ? vec3(1.0) : vec3(u_channel == 1.0, u_channel == 2.0, u_channel == 3.0);
      o = re(mix(c, x, only), s.a);
    }`,
      },
    ],
  },

  {
    type: 'posterize',
    kind: 'video',
    group: 'Color',
    name: 'Flat Colors',
    about: 'Fewer shades, like a poster',
    demo: { steps: 4 },
    params: [
      num('steps', 'Shades', 5, [2, 32], '', { step: 0.1, whole: true }),
      num('soft', 'Softness', 0, [0, 100], '%'),
      num('dots', 'Dither', 0, [0, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 x = un(s) * (u_steps - 1.0) + (hash(floor(uv * uRes / max(uPx * 2.0, 1.0))) - 0.5) * u_dots / 100.0;
      float w = max(u_soft / 200.0, 0.001);
      o = re((floor(x) + smoothstep(0.5 - w, 0.5 + w, fract(x))) / (u_steps - 1.0), s.a);
    }`,
      },
    ],
  },

  {
    type: 'threshold',
    kind: 'video',
    group: 'Color',
    name: 'Two Color',
    about: 'Everything becomes one color or the other',
    params: [
      num('level', 'Tips at', 50, [0, 100], '%'),
      num('soft', 'Softness', 4, [0, 100], '%'),
      color('dark', 'Dark', '#0b0b12'),
      color('bright', 'Bright', '#3ee6c8'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      float w = u_soft / 200.0 + 0.002;
      o = re(mix(u_dark, u_bright, smoothstep(u_level / 100.0 - w, u_level / 100.0 + w, lum(un(s)))), s.a);
    }`,
      },
    ],
  },

  {
    type: 'colorswap',
    kind: 'video',
    group: 'Color',
    name: 'Color Swap',
    about: 'Turn one color into another',
    demo: { from: '#e07a7a', to: '#3ee6c8', range: 45 },
    params: [
      color('from', 'From', '#ff3030'),
      color('to', 'To', '#3ee6c8'),
      num('range', 'Range', 25, [0, 100], '%'),
      num('soft', 'Softness', 25, [1, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s);
      float m = 1.0 - smoothstep(u_range / 100.0, (u_range + u_soft) / 100.0, distance(tintOf(c), tintOf(u_from))
        * 1.4);
      o = re(mix(c, u_to + (lum(c) - lum(u_to)) * 0.9, m * smoothstep(0.02, 0.12, saturationOf(c))), s.a);
    }`,
      },
    ],
  },

  {
    type: 'keepcolor',
    kind: 'video',
    group: 'Color',
    name: 'Keep One Color',
    about: 'Everything else turns grey',
    demo: { keep: '#ffd08a', range: 18 },
    params: [
      color('keep', 'Keep', '#ff3030'),
      num('range', 'Range', 25, [0, 100], '%'),
      num('soft', 'Softness', 20, [1, 100], '%'),
      num('rest', 'Rest of color', 0, [0, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s);
      float m = 1.0 - smoothstep(u_range / 100.0, (u_range + u_soft) / 100.0, distance(tintOf(c), tintOf(u_keep))
        * 1.4);
      o = re(mix(vec3(lum(c)), c, max(m * smoothstep(0.02, 0.12, saturationOf(c)), u_rest / 100.0)), s.a);
    }`,
      },
    ],
  },

  {
    type: 'rainbow',
    kind: 'video',
    group: 'Color',
    name: 'Color Cycle',
    about: 'Colors turn through the rainbow over time',
    demo: { spread: 80 },
    params: [
      num('speed', 'Speed', 0.25, [-4, 4], 'Hz'),
      num('spread', 'Spread', 0, [0, 200], '%'),
      num('angle', 'Angle', 0, [-180, 180], '°'),
      num('bright', 'By brightness', 0, [0, 200], '%'),
      num('amount', 'Tint', 35, [0, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s);
      float l = lum(c), x = uTime * u_speed + dot(uv - 0.5, turn(vec2(1, 0), u_angle)) * u_spread / 100.0 + l
        * u_bright / 100.0;
      vec3 turned = spun(c, x * 360.0), wheel = 0.5 + 0.5 * cos(2.0 * PI * (x + vec3(0.0, 0.33, 0.67)));
      o = re(mix(turned, wheel + (l - lum(wheel)) * 0.8, u_amount / 100.0), s.a);
    }`,
      },
    ],
  },
];
