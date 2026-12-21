'use strict';
// Where the picture sits and how it mixes with the tracks below.
// How these are written: catalog.js and glsl.js.

const BLEND_MODES = [
  ['source-over', 'Normal'],
  ['screen', 'Screen'],
  ['lighter', 'Add'],
  ['lighten', 'Lighten'],
  ['color-dodge', 'Dodge'],
  ['multiply', 'Multiply'],
  ['darken', 'Darken'],
  ['color-burn', 'Burn'],
  ['overlay', 'Overlay'],
  ['soft-light', 'Soft light'],
  ['hard-light', 'Hard light'],
  ['difference', 'Difference'],
  ['exclusion', 'Exclusion'],
  ['hue', 'Hue'],
  ['saturation', 'Saturation'],
  ['color', 'Color'],
  ['luminosity', 'Brightness'],
];

const FRAME_EFFECTS = [
  {
    type: 'transform',
    kind: 'video',
    group: 'Frame',
    name: 'Transform',
    about: 'Move, resize and turn the picture',
    single: true,
    demo: { scale: 62, rotation: -10 },
    params: [
      num('x', 'Across', 0, [-960, 960], 'px', { step: 1, soft: true }),
      num('y', 'Down', 0, [-960, 960], 'px', { step: 1, soft: true }),
      num('scale', 'Size', 100, [0, 300], '%', { step: 0.5, soft: true, floor: 0 }),
      num('rotation', 'Turn', 0, [-180, 180], '°', { step: 0.5, soft: true }),
    ],
  },

  {
    type: 'opacity',
    kind: 'video',
    group: 'Frame',
    name: 'Opacity',
    about: 'See through to the track below',
    single: true,
    demo: { amount: 45 },
    params: [num('amount', 'Opacity', 100, [0, 100], '%')],
  },

  {
    type: 'blend',
    kind: 'video',
    group: 'Frame',
    name: 'Blend',
    about: 'How this picture mixes with the track below',
    single: true,
    demo: { mode: 'overlay' },
    params: [pick('mode', 'Mode', 'screen', BLEND_MODES)],
  },

  {
    type: 'crop',
    kind: 'video',
    group: 'Frame',
    name: 'Crop',
    about: 'Trim the sides, round the corners, feather the edge',
    demo: { left: 18, right: 18, top: 10, bottom: 10, round: 60 },
    params: [
      num('left', 'Left', 0, [0, 100], '%'),
      num('right', 'Right', 0, [0, 100], '%'),
      num('top', 'Top', 0, [0, 100], '%'),
      num('bottom', 'Bottom', 0, [0, 100], '%'),
      num('round', 'Round corners', 0, [0, 100], '%'),
      num('soft', 'Feather', 0, [0, 300], 'px'),
    ],
    passes: [
      {
        body: `void main() {
      vec2 a = vec2(u_left, u_top) / 100.0 * uRes, b = (1.0 - vec2(u_right, u_bottom) / 100.0) * uRes;
      vec2 half_ = max((b - a) * 0.5, vec2(0.0)), d = abs(uv * uRes - (a + b) * 0.5) - half_;
      float r = min(half_.x, half_.y) * u_round / 100.0, edge = length(max(d + r, 0.0))
        + min(max(d.x + r, d.y + r), 0.0) - r;
      float cut = u_left + u_right + u_top + u_bottom + u_round + u_soft;
      o = texture(T, uv) * (cut == 0.0 ? 1.0 : 1.0 - smoothstep(-max(u_soft * uPx, 0.7), 0.0, edge));
    }`,
      },
    ],
  },

  {
    type: 'tilt',
    kind: 'video',
    group: 'Frame',
    name: 'Tilt 3D',
    about: 'Lean the picture back or swing it round in space',
    demo: { swing: 42, lean: 14, size: 85 },
    params: [
      num('swing', 'Swing', 0, [-360, 360], '°'),
      num('lean', 'Lean', 0, [-360, 360], '°'),
      num('size', 'Size', 100, [1, 300], '%'),
      num('depth', 'Depth', 50, [0, 100], '%'),
      pick('back', 'Back side', 'show', [
        ['show', 'Show it'],
        ['hide', 'Hide it'],
      ]),
    ],
    passes: [
      {
        body: `void main() { // follow each pixel's line of sight to the turned picture
      float far = mix(12.0, 1.1, u_depth / 100.0), a = radians(u_swing), b = radians(u_lean), aspect = uRes.x / uRes.y;
      vec3 right = vec3(cos(a), 0.0, sin(a)), down = vec3(sin(a) * sin(b), cos(b), -cos(a) * sin(b)),
        n = cross(right, down);
      vec3 ray = vec3((uv - 0.5) * vec2(aspect, 1.0) / (u_size / 100.0), far);
      float facing = dot(ray, n);
      if (abs(facing) < 1e-4) { o = vec4(0.0); return; }
      vec3 hit = ray * (far * n.z / facing) - vec3(0.0, 0.0, far);
      vec2 p = vec2(dot(hit, right) / aspect, dot(hit, down)) + 0.5;
      float ahead = step(0.0, far * n.z / facing);
      o = inside(T, p) * ahead * (u_back == 1.0 && facing < 0.0 ? 0.0 : 1.0);
    }`,
      },
    ],
  },

  {
    type: 'shadow',
    kind: 'video',
    group: 'Frame',
    name: 'Shadow & Outline',
    about: 'For cut-out pictures: a soft shadow and a line around the edge',
    demo: { distance: 90, soft: 70, line: 24, dark: 90 },
    demoOn: ['crop', { left: 22, right: 22, top: 20, bottom: 20, round: 70 }],
    params: [
      num('distance', 'Distance', 24, [0, 300], 'px'),
      num('angle', 'Angle', 45, [-180, 180], '°'),
      num('soft', 'Softness', 30, [0, 200], 'px'),
      num('dark', 'Shadow', 60, [0, 100], '%'),
      color('tone', 'Shadow color', '#000000'),
      num('line', 'Outline', 0, [0, 60], 'px'),
      color('lineTone', 'Outline color', '#ffffff'),
    ],
    passes: [
      ...blurBoth('u_soft * uPx'),
      {
        body: `void main() {
      vec4 s = texture(O, uv);
      float shade = inside(T, uv - turn(vec2(u_distance * uPx, 0.0), u_angle) / uRes).a * u_dark / 100.0, ring = 0.0;
      if (u_line > 0.0) for (int i = 0; i < 32; i++) {
        vec2 q = vec2(cos(float(i) * PI / 16.0), sin(float(i) * PI / 16.0)) * u_line * uPx / uRes;
        ring = max(ring, max(inside(O, uv + q).a, inside(O, uv + q * 0.5).a));
      }
      vec4 c = mix(vec4(u_tone, 1.0) * shade, vec4(u_lineTone, 1.0), ring);
      o = s + c * (1.0 - s.a);
    }`,
      },
    ],
  },
];
