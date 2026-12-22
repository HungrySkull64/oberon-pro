'use strict';
// Color grading: wheels, curves and looks from files. Those with `face` are set on
// something drawn for them in the Adjust panel (see color/).
// How these are written: catalog.js and glsl.js.

// The wheels, and the letters their controls start with.
const WHEELS = [
  ['sh', 'Shadows'],
  ['md', 'Midtones'],
  ['hl', 'Highlights'],
  ['al', 'Everything'],
];

const toneCurve = (key, label, line) => ({ key, label, type: 'curve', v: PLAIN_TONE, line, onFace: true });
const ringCurve = (key, label, about) => ({ key, label, type: 'curve', v: '', ring: true, about, onFace: true });

const GRADE_EFFECTS = [
  {
    type: 'wheels',
    kind: 'video',
    group: 'Color',
    name: 'Color Wheels',
    about: 'Tint and light the shadows, midtones and highlights',
    words: 'grade grading balance lift gamma gain',
    face: 'wheels',
    demo: { shX: 55, shY: -45, hlX: -50, hlY: 45, contrast: 20 },
    params: [
      ...WHEELS.map(([k]) => num(`${k}L`, 'Light', 0, [-100, 100], '', { onFace: true })),
      num('contrast', 'Contrast', 0, [-100, 100]),
      num('saturation', 'Saturation', 0, [-100, 100]),
      ...WHEELS.flatMap(([k, name]) => [
        num(`${k}X`, `${name}: blue`, 0, [-100, 100], '', { fold: 'Tints in numbers' }),
        num(`${k}Y`, `${name}: red`, 0, [-100, 100], '', { fold: 'Tints in numbers' }),
      ]),
    ],
    passes: [
      {
        // Across is blue against yellow and up is red against cyan, as on the Color
        // scope. Such a tint has no brightness of its own.
        body: `vec3 tint(float x, float y) { return vec3(1.5748 * y, -0.1873 * x - 0.4681 * y, 1.8556 * x) * 0.0022; }
    void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s) * exp2(u_alL / 100.0 * 1.5);
      c = pow(c, vec3(exp2(-u_mdL / 100.0 * 1.2)));
      float k = u_contrast / 100.0;
      vec3 x = clamp(c, 0.0, 1.0);
      c = k >= 0.0 ? mix(c, x * x * (3.0 - 2.0 * x), k) : mix(c, vec3(0.5), -k * 0.75);
      float l = clamp(lum(c), 0.0, 1.0), lo = (1.0 - l) * (1.0 - l), hi = l * l, mid = 1.0 - lo - hi;
      c = c * (1.0 + u_hlL / 100.0 * 0.32 * hi) + u_shL / 100.0 * 0.3 * lo;
      c += tint(u_shX, u_shY) * lo + tint(u_mdX, u_mdY) * mid + tint(u_hlX, u_hlY) * hi + tint(u_alX, u_alY) * 0.7;
      c = mix(vec3(lum(c)), c, 1.0 + u_saturation / 100.0);
      o = re(c, s.a);
    }`,
      },
    ],
  },

  {
    type: 'curves',
    kind: 'video',
    group: 'Color',
    name: 'Curves',
    about: 'Draw how bright every shade becomes, for the picture or for one color',
    words: 'grade grading tone contrast rgb',
    face: 'curves',
    demo: { all: '0 0, 25 12, 75 90, 100 100', blue: '0 20, 100 85' },
    params: [
      toneCurve('all', 'All', '#e8e8f2'),
      toneCurve('red', 'Red', '#ff6b6b'),
      toneCurve('green', 'Green', '#5fd98a'),
      toneCurve('blue', 'Blue', '#6b9bff'),
      pick('keep', 'Color', 'grow', [
        ['grow', 'Grows with contrast'],
        ['stay', 'Stays as it is'],
      ]),
    ],
    table: toneTable,
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = clamp(un(s), 0.0, 1.0);
      vec3 x = vec3(tableAt(vec3(c.r, 0, 0)).r, tableAt(vec3(c.g, 0, 0)).g, tableAt(vec3(c.b, 0, 0)).b);
      if (u_keep == 1.0) x = lum(x) + c - lum(c);
      o = re(x, s.a);
    }`,
      },
    ],
  },

  {
    type: 'huecurves',
    kind: 'video',
    group: 'Color',
    name: 'Color by Color',
    about: 'Change one color and leave the rest: a bluer sky, greener grass, calmer skin',
    words: 'grade grading hue saturation selective hsl curves',
    face: 'curves',
    demo: { hue: '70 50, 85 5, 100 50', sat: '2 95, 20 95, 50 50, 80 50' },
    params: [
      ringCurve('sat', 'Strength', 'Up: stronger. Down: greyer'),
      ringCurve('hue', 'Hue', 'Up or down: turn it into the colors beside it'),
      ringCurve('light', 'Light', 'Up: brighter. Down: darker'),
    ],
    table: ringTable,
    passes: [
      {
        body: `float hueOf(vec3 c) {
      float hi = max(max(c.r, c.g), c.b), w = max(saturationOf(c), 1e-4);
      float h = hi == c.r ? (c.g - c.b) / w : hi == c.g ? 2.0 + (c.b - c.r) / w : 4.0 + (c.r - c.g) / w;
      return fract(h / 6.0 + 1.0);
    }
    void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s);
      float sure = smoothstep(0.02, 0.14, saturationOf(c)); // greys have no color to go by
      vec3 by = tableAt(vec3(hueOf(c), 0, 0)).rgb * sure;
      float l = lum(c);
      c = spun(c, by.r * 90.0);
      c = lum(c) + (c - lum(c)) * (by.g < 0.0 ? 1.0 + by.g : 1.0 + by.g * 1.5);
      c *= (l * exp2(by.b * 1.3)) / max(lum(c), 1e-3);
      o = re(c, s.a);
    }`,
      },
    ],
  },

  {
    type: 'lut',
    kind: 'video',
    group: 'Color',
    name: 'Look File',
    about: 'A look made in other software, from a .cube file (LUT)',
    words: 'lut cube grade grading film log',
    params: [{ key: 'look', label: 'Look', type: 'lut', v: '' }, num('amount', 'Strength', 100, [0, 100], '%')],
    demo: { look: 'sample' },
    table: ({ look }) => {
      if (look === 'sample') return SAMPLE_LUT;
      return lutShelf.has(look) ? lutTable(lutShelf.get(look)) : NO_LUT;
    },
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = clamp(un(s), 0.0, 1.0);
      vec3 x = uTable.y > 1.5 ? tableAt(c).rgb
        : vec3(tableAt(vec3(c.r, 0, 0)).r, tableAt(vec3(c.g, 0, 0)).g, tableAt(vec3(c.b, 0, 0)).b);
      o = re(mix(c, x, u_amount / 100.0), s.a);
    }`,
      },
    ],
  },
];
