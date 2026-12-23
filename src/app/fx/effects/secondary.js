'use strict';
// Color tools for people who grade: footage a camera recorded in log, and changing only
// what has a color picked in the picture. See color/camera-log.js and color/picked.js.
// How these are written: catalog.js and glsl.js.

const RANGE_FOLD = { fold: 'Range in numbers' };
const PICKED_TINT_FOLD = { fold: 'Tint in numbers' };

const SECONDARY_EFFECTS = [
  {
    type: 'cameralog',
    kind: 'video',
    group: 'Color',
    name: 'Camera Log',
    about: 'Turns flat, grey log footage into true colors, for the camera it came from',
    words: 'grade grading log slog s-log sony canon panasonic fuji nikon dji apple arri raw flat rec709 convert',
    early: true,
    needsMedia: true,
    setUp: (c, id) => {
      const full = !!c.m.info?.video?.fullRange;
      c.effects = withParam(c.effects, id, 'levels', full ? 'full' : 'video');
      lookChanged();
    },
    demo: { exposure: 0.4 },
    demoOn: ['light', { contrast: -70 }],
    params: [
      pick(
        'camera',
        'Recorded in',
        'slog3',
        CAMERA_LOGS.map(({ id, name }) => [id, name]),
      ),
      num('exposure', 'Exposure', 0, [-4, 4], 'EV'),
      num('roll', 'Soft highlights', 50, [0, 100], '%'),
      pick('levels', 'Levels', 'video', [
        ['video', 'Video (usual)'],
        ['full', 'Full'],
      ]),
    ],
    table: cameraTable,
    passes: [
      {
        body: `uniform vec3 uRed, uGreen, uBlue;
    float lit(float v) { return tableAt(vec3(v, 0, 0)).r; }
    void main() {
      vec4 s = texture(T, uv);
      vec3 c = clamp(un(s), 0.0, 1.0);
      c = vec3(lit(c.r), lit(c.g), lit(c.b)) * exp2(u_exposure);
      c = max(vec3(dot(uRed, c), dot(uGreen, c), dot(uBlue, c)), 0.0);
      c = mix(c * 4.5, 1.099 * pow(c, vec3(0.45)) - 0.099, step(0.018, c)); // a screen's own curve
      float k = 1.0 - 0.6 * u_roll / 100.0, room = max(1.0 - k, 1e-3);
      c = min(c, k) + room * (1.0 - exp(-max(c - k, 0.0) / room));
      o = re(c, s.a);
    }`,
      },
    ],
  },

  {
    type: 'picked',
    kind: 'video',
    group: 'Color',
    name: 'Picked Color',
    about: 'Point at a color in the picture, and change only what has it: skin, sky, a shirt',
    words: 'grade grading key qualifier secondary select eyedropper skin sky mask hsl',
    face: 'picked',
    setUp: (c, id) => sampler.open(c, id),
    demo: { hue: 20, hueW: 90, satHi: 100, turn: 150, strength: 40 },
    params: [
      num('hue', 'Hue', 24, [0, 360], '°', RANGE_FOLD),
      num('hueW', 'Hue width', 40, [2, 360], '°', RANGE_FOLD),
      num('satLo', 'Strength from', 12, [0, 100], '%', RANGE_FOLD),
      num('satHi', 'Strength to', 75, [0, 100], '%', RANGE_FOLD),
      num('lightLo', 'Light from', 15, [0, 100], '%', RANGE_FOLD),
      num('lightHi', 'Light to', 95, [0, 100], '%', RANGE_FOLD),
      num('soft', 'Soft edge', 25, [0, 100], '%'),
      num('clean', 'Smooth', 0, [0, 60], 'px'),
      pick('flip', 'Change', 'in', [
        ['in', 'What is picked'],
        ['out', 'Everything else'],
      ]),
      num('tnL', 'Light', 0, [-100, 100]),
      num('contrast', 'Contrast', 0, [-100, 100]),
      num('strength', 'Saturation', 0, [-100, 100]),
      num('turn', 'Turn hue', 0, [-180, 180], '°'),
      num('tnX', 'Tint: blue', 0, [-100, 100], '', PICKED_TINT_FOLD),
      num('tnY', 'Tint: red', 0, [-100, 100], '', PICKED_TINT_FOLD),
    ],
    passes: [
      {
        // How much each pixel is picked: colorParts() in color/picked.js.
        body: `float band(float x, float lo, float hi, float soft) {
      return smoothstep(lo - soft, lo, x) * (1.0 - smoothstep(hi, hi + soft, x));
    }
    void main() {
      vec3 c = clamp(un(texture(T, uv)), 0.0, 1.0);
      float w = saturationOf(c), top = max(max(c.r, c.g), c.b), soft = max(u_soft, 0.1), m = 1.0;
      if (u_hueW < 360.0) {
        float gap = abs(fract(hueOf(c) - u_hue / 360.0 + 0.5) - 0.5) * 360.0;
        m = (1.0 - smoothstep(u_hueW * 0.5, u_hueW * 0.5 + soft * 0.8, gap)) * smoothstep(0.01, 0.05, w);
      }
      m *= band(100.0 * w / max(top, 0.0392), u_satLo, u_satHi, soft * 0.5);
      m *= band(100.0 * lum(c), u_lightLo, u_lightHi, soft * 0.5);
      o = vec4(vec3(u_flip == 1.0 ? 1.0 - m : m), 1.0);
    }`,
      },
      ...blurBoth('u_clean * uPx'),
      {
        // uShow: 1 while the Color panel shows what is picked (layers.js).
        body: `uniform float uShow;
    vec3 tint(float x, float y) { return vec3(1.5748 * y, -0.1873 * x - 0.4681 * y, 1.8556 * x) * 0.0022; }
    void main() {
      vec4 s = texture(O, uv);
      float m = texture(T, uv).r;
      vec3 was = un(s);
      if (uShow == 1.0) { o = re(mix(vec3(lum(was) * 0.3), was, m), s.a); return; }
      vec3 c = spun(was, u_turn) * exp2(u_tnL / 100.0 * 1.5);
      c = (c - 0.5) * (1.0 + u_contrast / 100.0 * (u_contrast > 0.0 ? 1.2 : 0.8)) + 0.5;
      c += tint(u_tnX, u_tnY);
      c = mix(vec3(lum(c)), c, 1.0 + u_strength / 100.0);
      o = re(mix(was, c, m), s.a);
    }`,
      },
    ],
  },
];
