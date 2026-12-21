'use strict';
// Looks of our own.
// How these are written: catalog.js and glsl.js.

const ORIGINAL_EFFECTS = [
  {
    type: 'driftwave',
    kind: 'video',
    group: 'Wave Cut Originals',
    name: 'Drift',
    about: 'Liquid currents carry the picture, light splitting on every crest',
    demo: { amount: 90 },
    params: [
      num('amount', 'Current', 40, [0, 100], '%'),
      num('size', 'Wave size', 50, [5, 100], '%'),
      num('light', 'Crest light', 45, [0, 100], '%'),
      num('speed', 'Speed', 40, [0, 200], '%'),
    ],
    passes: [
      {
        body: `
    float swell(vec2 p, float t) {
      float h = 0.0, a = 1.0;
      for (int i = 0; i < 4; i++) {
        p += vec2(sin(p.y * 1.3 + t), cos(p.x * 1.1 - t * 0.7)) * 0.6;
        h += a * sin(p.x + p.y * 0.6 + t); p = turn(p, 37.0) * 1.6; a *= 0.5;
      }
      return h;
    }
    void main() {
      vec2 p = (uv - 0.5) * uRes / uRes.y / (0.04 + u_size / 100.0 * 0.32);
      float t = uTime * u_speed / 100.0 * 2.0, e = 0.05;
      float h = swell(p, t);
      vec2 g = vec2(swell(p + vec2(e, 0), t) - h, swell(p + vec2(0, e), t) - h) / e;
      vec2 d = g * u_amount / 100.0 * 0.028 * vec2(uRes.y / uRes.x, 1.0);
      float crest = smoothstep(0.55, 1.6, h) * u_light / 100.0;
      vec4 r = texture(T, mirrored(uv + d * (1.0 + 0.5 * u_light / 100.0)));
      vec4 m = texture(T, mirrored(uv + d));
      vec4 b = texture(T, mirrored(uv + d * (1.0 - 0.5 * u_light / 100.0)));
      vec3 c = vec3(r.r, m.g, b.b);
      vec3 shine = mix(vec3(0.545, 0.486, 1.0), vec3(0.243, 0.902, 0.784), 0.5 + 0.5 * sin(h * 2.0 + p.x));
      c = mix(c, screened(clamp(c, 0.0, 1.0), shine * crest * (0.3 + 0.7 * lum(c))), m.a);
      o = vec4(c, max(m.a, max(c.r, max(c.g, c.b))));
    }`,
      },
    ],
  },

  {
    type: 'undertow',
    kind: 'video',
    group: 'Wave Cut Originals',
    name: 'Undertow',
    about: 'Drags light toward the center in long trails',
    demo: { amount: 80 },
    params: [
      num('amount', 'Pull', 45, [0, 100], '%'),
      num('swirl', 'Swirl', 20, [-100, 100], '%'),
      num('glow', 'Glow', 50, [0, 100], '%'),
    ],
    passes: [
      {
        mip: true,
        body: `void main() {
      vec2 d = (uv - 0.5) * uRes; float pull = u_amount / 100.0, w = 0.0, lod = max(0.0, log2(length(d) * pull / 48.0));
      vec4 c = vec4(0.0); vec3 hot = vec3(0.0);
      float j = hash(gl_FragCoord.xy) / 48.0;
      for (int i = 0; i < 48; i++) {
        float x = float(i) / 48.0 + j, k = 1.0 - x * 0.8;
        vec4 s = textureLod(T, mirrored(0.5 + turn(d * (1.0 - x * pull * 0.75), x * u_swirl * 0.9) / uRes), lod);
        c += s * k; hot = max(hot, s.rgb * (1.0 - x)); w += k;
      }
      vec4 s = texture(T, uv);
      c = mix(s, c / w, clamp(pull * 3.0, 0.0, 1.0) * smoothstep(0.0, 0.25, length(d) / uRes.y));
      vec3 g = hot * hot * mix(vec3(0.243, 0.902, 0.784), vec3(0.545, 0.486, 1.0), clamp(length(d) / uRes.y, 0.0, 1.0));
      c.rgb = screened(clamp(c.rgb, 0.0, 1.0), g * u_glow / 100.0 * pull);
      o = vec4(c.rgb, max(c.a, max(c.r, max(c.g, c.b))));
    }`,
      },
    ],
  },

  {
    type: 'neon',
    kind: 'video',
    group: 'Wave Cut Originals',
    name: 'Neon Reef',
    about: 'Outlines light up in two glowing colors',
    demo: { dim: 80 },
    params: [
      color('a', 'Color one', '#8b7cff'),
      color('b', 'Color two', '#3ee6c8'),
      num('amount', 'Glow', 100, [0, 200], '%'),
      num('dim', 'Dim picture', 70, [0, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
        vec2 e = max(1.0, 1.5 * uPx) / uRes;
        #define L(x, y) lum(texture(T, uv + vec2(x, y) * e).rgb)
        float a = L(-1, -1), b = L(0, -1), c = L(1, -1), d = L(-1, 0), f = L(1, 0), g = L(-1, 1), h = L(0, 1),
          i = L(1, 1);
        float edge = length(vec2(c + 2.0 * f + i - a - 2.0 * d - g, g + 2.0 * h + i - a - 2.0 * b - c));
        float side = 0.5 + 0.5 * sin(uv.x * 3.0 + uv.y * 4.0 + uTime * 0.8);
        o = vec4(mix(u_a, u_b, smoothstep(0.2, 0.8, side)) * smoothstep(0.12, 0.7, edge), 1.0);
      }`,
        save: true,
      },
      ...blurBoth('16.0 * uPx'),
      {
        body: `void main() {
        vec4 s = texture(O, uv);
        vec3 line = texture(S, uv).rgb, halo = texture(T, uv).rgb;
        vec3 c = s.rgb * (1.0 - u_dim / 100.0);
        c = screened(c, clamp((line + halo * 2.2) * u_amount / 100.0, 0.0, 1.0));
        o = vec4(c, max(s.a, max(c.r, max(c.g, c.b))));
      }`,
      },
    ],
  },

  {
    type: 'glitch',
    kind: 'video',
    group: 'Wave Cut Originals',
    name: 'Signal Break',
    about: 'Bursts of torn, shifted, color-split blocks',
    demo: { amount: 100, rate: 100 },
    params: [
      num('amount', 'Damage', 50, [0, 100], '%'),
      num('rate', 'How often', 50, [0, 100], '%'),
      num('speed', 'Speed', 10, [1, 30], '/s'),
    ],
    passes: [
      {
        body: `void main() {
      float k = u_amount / 100.0, f = floor(uTime * u_speed);
      float live = step(1.0 - (0.15 + 0.85 * u_rate / 100.0), hash(vec2(f, 11.0)));
      vec2 p = uv; float row = floor(uv.y * (4.0 + 20.0 * hash(vec2(f, 2.0))));
      float torn = step(1.0 - 0.45 * k, hash(vec2(row, f))) * live;
      p.x += torn * (hash(vec2(row, f + 1.0)) - 0.5) * 0.35 * k;
      vec2 cell = floor(uv * vec2(10.0, 14.0));
      float bad = step(1.0 - 0.12 * k, hash(cell + f * 3.0)) * live;
      p += bad * (vec2(hash(cell + f), hash(cell + f + 9.0)) - 0.5) * 0.3 * k;
      float d = (0.004 + 0.02 * torn + 0.02 * bad) * k * live;
      vec4 r = texture(T, mirrored(p + vec2(d, 0))), g = texture(T, mirrored(p)),
        b = texture(T, mirrored(p - vec2(d, 0)));
      vec3 c = vec3(r.r, g.g, b.b);
      c = mix(c, c.gbr, bad * step(0.6, hash(cell + f + 4.0)));
      c *= 1.0 - 0.15 * k * live * step(0.5, fract(uv.y * uRes.y / uPx / 4.0));
      o = vec4(min(c, vec3(1.0)), max(g.a, max(c.r, max(c.g, c.b))));
    }`,
      },
    ],
  },

  {
    type: 'shallows',
    kind: 'video',
    group: 'Wave Cut Originals',
    name: 'Shallows',
    about: 'Sunlight dancing on the sea floor, with the water in front',
    demo: { light: 90, size: 380 },
    params: [
      num('light', 'Light', 55, [0, 200], '%'),
      num('size', 'Size', 300, [40, 1200], 'px'),
      num('sway', 'Sway', 10, [0, 100], 'px'),
      num('speed', 'Speed', 50, [0, 300], '%'),
      num('deep', 'Depth', 35, [0, 100], '%'),
      color('water', 'Water', '#1c8ca8'),
    ],
    passes: [
      {
        body: `
    float net(vec2 p, float t) { // thin bright lines where ripples focus the light
      float v = 1.0;
      for (int i = 0; i < 3; i++) {
        p = turn(p, 51.0) * 1.15 + 3.7;
        vec2 q = p + vec2(sin(p.y * 1.7 + t), cos(p.x * 1.5 - t * 0.8)) * 0.55;
        v = min(v, abs(sin(q.x * 1.6 + t * 0.4) + cos(q.y * 1.6 - t * 0.3)));
      }
      return pow(1.0 - clamp(v, 0.0, 1.0), 9.0);
    }
    void main() {
      vec2 p = uv * uRes / uPx / u_size * 4.0; float t = uTime * u_speed / 100.0 * 2.0;
      vec4 s = texture(T, mirrored(uv + vec2(sin(p.y * 1.3 + t), cos(p.x * 1.1 + t * 0.8)) * u_sway * uPx / uRes));
      vec3 c = mix(un(s), un(s) * u_water * 1.7 + u_water * 0.12, u_deep / 100.0);
      vec3 light = vec3(net(p, t), net(p + 0.03, t), net(p + 0.06, t)) * mix(vec3(1.0), u_water + 0.4, 0.4);
      o = re(c + light * u_light / 100.0 * (0.12 + 0.5 * lum(c)), s.a);
    }`,
      },
    ],
  },

  {
    type: 'afterglow',
    kind: 'video',
    group: 'Wave Cut Originals',
    name: 'Night Tide',
    about: 'The dark parts fill with drifting sparks of glowing plankton',
    demo: { amount: 150, size: 40 },
    params: [
      num('amount', 'Glow', 90, [0, 200], '%'),
      num('size', 'Spark spacing', 26, [6, 150], 'px'),
      num('reach', 'Reach', 50, [0, 100], '%'),
      num('speed', 'Drift', 50, [-300, 300], '%'),
      color('a', 'Color one', '#3ee6c8'),
      color('b', 'Color two', '#8b7cff'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv);
      vec3 c = un(s), sum = vec3(0.0);
      float t = uTime * u_speed / 100.0, dark = smoothstep(u_reach / 100.0 + 0.2, u_reach / 100.0 - 0.3, lum(c));
      for (int k = 0; k < 3; k++) {
        float z = 1.0 + float(k) * 0.7;
        vec2 p = uv * uRes / uPx / u_size / z + vec2(t * 0.6 / z, sin(t * 0.4 + float(k)) * 0.5) + float(k) * 31.0,
          i = floor(p);
        float current = noise(i * 0.12 + t * 0.3);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 n = i + vec2(x, y);
          vec2 at = n + 0.5 + 0.4 * sin(vec2(hash(n), hash(n + 7.0)) * 6.28 + t * 1.5);
          float blink = pow(0.5 + 0.5 * sin(hash(n + 3.0) * 40.0 + t * 3.0), 3.0) * step(0.45, hash(n + 11.0));
          sum += mix(u_a, u_b, hash(n + 5.0)) * blink * exp(-dot(p - at, p - at) * 28.0)
            * smoothstep(0.2, 0.8, current + 0.25);
        }
      }
      sum += mix(u_a, u_b, noise(uv * 3.0 + t * 0.2)) * 0.18 * noise(uv * 5.0 - t * 0.3);
      o = re(screened(clamp(c, 0.0, 1.0), clamp(sum * dark * u_amount / 100.0, 0.0, 1.0)), s.a);
    }`,
      },
    ],
  },

  {
    type: 'riptide',
    kind: 'video',
    group: 'Wave Cut Originals',
    name: 'Riptide',
    about: 'Bright parts melt and run in long liquid strands',
    demo: { length: 420 },
    params: [
      num('length', 'Length', 220, [0, 1000], 'px'),
      num('angle', 'Direction', 90, [-180, 180], '°'),
      num('from', 'Starts at', 45, [0, 100], '%'),
      num('strands', 'Strand width', 8, [1, 100], 'px'),
      num('speed', 'Flow', 60, [0, 400], '%'),
      num('curl', 'Curl', 30, [0, 100], '%'),
    ],
    passes: [
      {
        body: `void main() {
      vec4 s = texture(T, uv), best = s;
      vec2 d = turn(vec2(1, 0), u_angle), across = vec2(-d.y, d.x), q = uv * uRes / uPx;
      float lane = dot(q, across) + (noise(q / 90.0 + uTime * u_speed / 300.0) - 0.5) * u_curl * 1.6, t = uTime
        * u_speed / 100.0;
      float len = u_length * (0.15 + 0.85 * noise(vec2(lane / u_strands, t * 0.7)))
        * (0.7 + 0.3 * sin(t + lane * 0.05));
      for (int i = 1; i <= 48; i++) {
        float x = float(i) / 48.0;
        vec2 bend = across * sin(x * 5.0 + t * 2.0 + lane * 0.02) * u_curl * 0.25 * x * clamp(len / 60.0, 0.0, 1.0);
        vec4 up = inside(T, uv + (bend - d * len * x) * uPx / uRes);
        float l = lum(up.rgb), run = smoothstep(u_from / 100.0, u_from / 100.0 + 0.15, l) * (1.0 - x * x);
        if (l * run > lum(best.rgb)) best = mix(best, up, run);
      }
      o = best;
    }`,
      },
    ],
  },
];
