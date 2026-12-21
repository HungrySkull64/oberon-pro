'use strict';
// Film, tape, print and screen looks.
// How these are written: catalog.js and glsl.js.

const TEXTURE_EFFECTS = [
  {
    type: 'grain',
    kind: 'video',
    group: 'Texture',
    name: 'Film Grain',
    about: 'Living film texture',
    demo: { amount: 70, size: 14 },
    params: [
      num('amount', 'Amount', 25, [0, 100], '%'),
      num('size', 'Size', 2, [1, 20], 'px'),
      num('hue', 'Color', 0, [0, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec2 p = uv * uRes / uPx / u_size; float f = floor(uTime * 24.0);
      vec2 q = p + vec2(hash(vec2(f, 3.1)), hash(vec2(f, 7.7))) * 511.0;
      vec3 n = vec3(noise(q), noise(q + 71.3), noise(q + 173.9)) + 0.5
        * vec3(hash(floor(q)), hash(floor(q) + 19.0), hash(floor(q) + 53.0)) - 0.75;
      n = mix(vec3(n.r), n, u_hue / 100.0);
      vec3 c = un(s); float l = lum(c);
      o = re(c + n * u_amount / 100.0 * (0.25 + 0.75 * (1.0 - abs(2.0 * l - 1.0))) * 0.7, s.a);
    }`,
      },
    ],
  },
  {
    type: 'vignette',
    kind: 'video',
    group: 'Texture',
    name: 'Vignette',
    about: 'Darker corners',
    demo: { amount: 85 },
    params: [
      num('amount', 'Amount', 50, [-100, 100], '%'),
      num('size', 'Size', 55, [0, 100], '%'),
      num('soft', 'Softness', 60, [1, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      float r = length((uv - 0.5) * 2.0) / 1.4142, a = u_size / 100.0, w = u_soft / 100.0;
      float v = smoothstep(a - w * 0.5, a + w * 0.5 + 0.001, r) * u_amount / 100.0;
      vec3 c = un(s);
      o = re(v > 0.0 ? c * (1.0 - v) : mix(c, vec3(1.0), -v), s.a);
    }`,
      },
    ],
  },
  {
    type: 'tape',
    kind: 'video',
    group: 'Texture',
    name: 'Worn Tape',
    about: 'Scanlines, bleeding color and tracking wobble',
    demo: { amount: 100 },
    params: [
      num('amount', 'Wear', 50, [0, 100], '%'),
      num('lines', 'Scanlines', 35, [0, 100], '%'),
      num('bleed', 'Color bleed', 50, [0, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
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
    }`,
      },
    ],
  },
  {
    type: 'flash',
    kind: 'video',
    group: 'Texture',
    name: 'Flash',
    about: 'Strobe or flicker, on a beat you set',
    demo: { amount: 60, rate: 0.7, start: 85 },
    params: [
      num('amount', 'Amount', 80, [0, 100], '%'),
      num('rate', 'Rate', 2, [0.1, 30], 'Hz', { step: 0.05 }),
      num('length', 'Length', 35, [1, 100], '%'),
      num('start', 'Start', 0, [0, 100], '%'),
      pick('kind', 'Kind', 'fade', [
        ['fade', 'Flash and fade'],
        ['blink', 'Blink'],
        ['flicker', 'Flicker'],
      ]),
      color('tone', 'Color', '#ffffff'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      float x = fract(uTime * u_rate - u_start / 100.0) / (u_length / 100.0), k = x < 1.0 ? pow(1.0 - x, 2.0) : 0.0;
      if (u_kind == 1.0) k = step(x, 1.0);
      if (u_kind == 2.0) k = pow(noise(vec2(uTime * u_rate * 4.0, 3.0)), 3.0) * 1.5;
      o = re(mix(un(s), u_tone, clamp(k * u_amount / 100.0, 0.0, 1.0)), s.a);
    }`,
      },
    ],
  },
  {
    type: 'leak',
    kind: 'video',
    group: 'Texture',
    name: 'Light Leak',
    about: 'Warm light drifting in from the edges',
    demo: { amount: 100 },
    params: [
      num('amount', 'Amount', 70, [0, 200], '%'),
      num('size', 'Size', 50, [5, 100], '%'),
      num('speed', 'Speed', 50, [-300, 300], '%'),
      num('angle', 'From', 0, [-180, 180], '°'),
      color('a', 'Color one', '#ff7a3c'),
      color('b', 'Color two', '#ff3c8e'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec2 d = turn(uv - 0.5, -u_angle); float t = uTime * u_speed / 100.0;
      float wide = u_size / 100.0 * (0.7 + 0.6 * noise(vec2(d.y * 2.0 + t * 0.5, t * 0.6)));
      float glow = smoothstep(wide, 0.0, d.x + 0.5) + 0.6 * smoothstep(wide * 0.6, 0.0, 0.5 - d.x)
        * noise(vec2(t * 0.8, d.y * 1.5));
      vec3 tone = mix(u_a, u_b, noise(vec2(d.y * 2.5 - t, d.x * 3.0 + t)));
      vec3 c = screened(clamp(un(s), 0.0, 1.0), clamp(tone * glow * u_amount / 100.0, 0.0, 1.0));
      o = re(c, s.a);
    }`,
      },
    ],
  },
];
