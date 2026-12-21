'use strict';
// Film, tape, print and screen looks.
// How these are written: catalog.js and glsl.js.

const TEXTURE_EFFECTS = [
  {
    type: 'grain', kind: 'video', group: 'Texture', name: 'Film Grain', about: 'Living film texture',
    demo: { amount: 70, size: 14 },
    params: [
      num('amount', 'Amount', 25, 0, 100, '%'),
      num('size', 'Size', 2, 1, 20, 'px'),
      num('hue', 'Color', 0, 0, 100, '%'),
    ],
    passes: [{ body: `void main() {
      vec4 s = texture(T, uv);
      vec2 p = uv * uRes / uPx / u_size; float f = floor(uTime * 24.0);
      vec2 q = p + vec2(hash(vec2(f, 3.1)), hash(vec2(f, 7.7))) * 511.0;
      vec3 n = vec3(noise(q), noise(q + 71.3), noise(q + 173.9)) + 0.5
        * vec3(hash(floor(q)), hash(floor(q) + 19.0), hash(floor(q) + 53.0)) - 0.75;
      n = mix(vec3(n.r), n, u_hue / 100.0);
      vec3 c = un(s); float l = lum(c);
      o = re(c + n * u_amount / 100.0 * (0.25 + 0.75 * (1.0 - abs(2.0 * l - 1.0))) * 0.7, s.a);
    }` }],
  },

  {
    type: 'vignette', kind: 'video', group: 'Texture', name: 'Vignette', about: 'Darker corners',
    demo: { amount: 85 },
    params: [
      num('amount', 'Amount', 50, -100, 100, '%'),
      num('size', 'Size', 55, 0, 100, '%'),
      num('soft', 'Softness', 60, 1, 100, '%'),
    ],
    passes: [{ body: `void main() {
      vec4 s = texture(T, uv);
      float r = length((uv - 0.5) * 2.0) / 1.4142, a = u_size / 100.0, w = u_soft / 100.0;
      float v = smoothstep(a - w * 0.5, a + w * 0.5 + 0.001, r) * u_amount / 100.0;
      vec3 c = un(s);
      o = re(v > 0.0 ? c * (1.0 - v) : mix(c, vec3(1.0), -v), s.a);
    }` }],
  },

  {
    type: 'tape', kind: 'video', group: 'Texture', name: 'Worn Tape',
      about: 'Scanlines, bleeding color and tracking wobble',
    demo: { amount: 100 },
    params: [
      num('amount', 'Wear', 50, 0, 100, '%'),
      num('lines', 'Scanlines', 35, 0, 100, '%'),
      num('bleed', 'Color bleed', 50, 0, 100, '%'),
    ],
    passes: [{ body: `void main() {
      float k = u_amount / 100.0, line = floor(uv.y * uRes.y / uPx / 3.0), f = floor(uTime * 24.0);
      float wob = (noise(vec2(line * 0.04, f * 0.35)) - 0.5) * 10.0 * k + (hash(vec2(line, f)) - 0.5) * 2.5 * k;
      float band = smoothstep(0.06, 0.0, abs(fract(uv.y + uTime * 0.09) - 0.5) - 0.02) * k;
      wob += band * (hash(vec2(line, f + 5.0)) - 0.3) * 60.0;
      vec2 p = uv + vec2(wob * uPx / uRes.x, 0.0);
      vec4 s = texture(T, clamp(p, 0.0, 1.0));
      vec3 soft = vec3(0.0); // color smears sideways, brightness stays sharp
      for (int i = 0; i < 9;
      i++) soft += un(texture(T,
        clamp(p - vec2(float(i) * 5.0 * u_bleed / 100.0 * uPx / uRes.x, 0.0), 0.0, 1.0))) / 9.0;
      vec3 c = un(s); c = soft + (lum(c) - lum(soft));
      c = mix(c, vec3(lum(c)), 0.2 * k) * vec3(1.0 + 0.05 * k, 1.0, 1.0 - 0.06 * k) + 0.05 * k;
      c += (hash(vec2(floor(uv.x * uRes.x / uPx / 3.0), line + f * 37.0)) - 0.5) * (0.12 * k + band * 0.5);
      c *= 1.0 - u_lines / 100.0 * 0.55 * (0.5 + 0.5 * cos(uv.y * uRes.y / uPx / 6.0 * 2.0 * PI));
      o = re(c, s.a);
    }` }],
  },

  {
    type: 'halftone', kind: 'video', group: 'Texture', name: 'Halftone',
      about: 'Printed dots, lines or a comic-book look',
    demo: { size: 60 },
    params: [
      pick('shape', 'Shape', 'dots', [['dots', 'Dots'], ['lines', 'Lines'], ['cross', 'Crosshatch']]),
      num('size', 'Size', 12, 3, 100, 'px'),
      num('angle', 'Angle', 30, -180, 180, '°'),
      num('contrast', 'Contrast', 50, 0, 100, '%'),
      pick('ink', 'Ink', 'print', [['print', 'Full color print'], ['photo', 'Picture colors'], ['two', 'Two colors']]),
      color('dark', 'Ink color', '#0b0b12'),
      color('paper', 'Paper', '#f4f1e8'),
    ],
    passes: [{ mip: true, body: `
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
    }` }],
  },

  {
    type: 'ledwall', kind: 'video', group: 'Texture', name: 'LED Wall',
      about: 'Glowing pixels up close, or an old TV tube',
    demo: { size: 60 },
    params: [
      num('size', 'Pixel size', 14, 3, 120, 'px'),
      num('gap', 'Gap', 30, 0, 90, '%'),
      pick('shape', 'Light', 'round', [['round', 'Round'], ['square', 'Square'], ['rgb', 'Red, green, blue bars']]),
      num('bright', 'Brightness', 150, 50, 400, '%'),
      num('roll', 'Rolling line', 0, 0, 100, '%'),
    ],
    passes: [{ mip: true, body: `void main() {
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
    }` }],
  },

  {
    type: 'sketch', kind: 'video', group: 'Texture', name: 'Sketch', about: 'Pencil lines on paper',
    demo: { width: 8 },
    params: [
      num('strength', 'Lines', 100, 0, 300, '%'),
      num('width', 'Line width', 2, 0.5, 12, 'px'),
      num('shade', 'Shading', 50, 0, 100, '%'),
      num('tint', 'Keep color', 0, 0, 100, '%'),
      num('jitter', 'Wobble', 20, 0, 100, '%'),
      color('pencil', 'Pencil', '#22222c'),
      color('paper', 'Paper', '#f4f1e8'),
    ],
    passes: [{ body: `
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
    }` }],
  },

  {
    type: 'paint', kind: 'video', group: 'Texture', name: 'Paint', about: 'Smooth brush strokes like an oil painting',
    demo: { size: 50 },
    params: [
      num('size', 'Brush', 8, 1, 60, 'px'),
      num('color', 'Color', 120, 0, 300, '%'),
      num('canvas', 'Canvas', 20, 0, 100, '%'),
    ],
    passes: [{ body: `void main() { // of four corners around the pixel, keep the calmest one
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
    }` }],
  },

  {
    type: 'flash', kind: 'video', group: 'Texture', name: 'Flash', about: 'Strobe or flicker, on a beat you set',
    demo: { amount: 60, rate: 0.7, start: 85 },
    params: [
      num('amount', 'Amount', 80, 0, 100, '%'),
      num('rate', 'Rate', 2, 0.1, 30, 'Hz', { step: 0.05 }),
      num('length', 'Length', 35, 1, 100, '%'),
      num('start', 'Start', 0, 0, 100, '%'),
      pick('kind', 'Kind', 'fade', [['fade', 'Flash and fade'], ['blink', 'Blink'], ['flicker', 'Flicker']]),
      color('tone', 'Color', '#ffffff'),
    ],
    passes: [{ body: `void main() {
      vec4 s = texture(T, uv);
      float x = fract(uTime * u_rate - u_start / 100.0) / (u_length / 100.0), k = x < 1.0 ? pow(1.0 - x, 2.0) : 0.0;
      if (u_kind == 1.0) k = step(x, 1.0);
      if (u_kind == 2.0) k = pow(noise(vec2(uTime * u_rate * 4.0, 3.0)), 3.0) * 1.5;
      o = re(mix(un(s), u_tone, clamp(k * u_amount / 100.0, 0.0, 1.0)), s.a);
    }` }],
  },

  {
    type: 'leak', kind: 'video', group: 'Texture', name: 'Light Leak', about: 'Warm light drifting in from the edges',
    demo: { amount: 100 },
    params: [
      num('amount', 'Amount', 70, 0, 200, '%'),
      num('size', 'Size', 50, 5, 100, '%'),
      num('speed', 'Speed', 50, -300, 300, '%'),
      num('angle', 'From', 0, -180, 180, '°'),
      color('a', 'Color one', '#ff7a3c'),
      color('b', 'Color two', '#ff3c8e'),
    ],
    passes: [{ body: `void main() {
      vec4 s = texture(T, uv);
      vec2 d = turn(uv - 0.5, -u_angle); float t = uTime * u_speed / 100.0;
      float wide = u_size / 100.0 * (0.7 + 0.6 * noise(vec2(d.y * 2.0 + t * 0.5, t * 0.6)));
      float glow = smoothstep(wide, 0.0, d.x + 0.5) + 0.6 * smoothstep(wide * 0.6, 0.0, 0.5 - d.x)
        * noise(vec2(t * 0.8, d.y * 1.5));
      vec3 tone = mix(u_a, u_b, noise(vec2(d.y * 2.5 - t, d.x * 3.0 + t)));
      vec3 c = screened(clamp(un(s), 0.0, 1.0), clamp(tone * glow * u_amount / 100.0, 0.0, 1.0));
      o = re(c, s.a);
    }` }],
  },
];
