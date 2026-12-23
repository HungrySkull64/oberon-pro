'use strict';
// Transitions that bend, break or blur one picture into the next.

const BEND_TRANSITIONS = [
  {
    type: 'whirl',
    name: 'Whirlpool',
    about: 'The picture is stirred round until it is the next clip',
    params: [
      num('turns', 'Turns', 360, [-1440, 1440], '°', { step: 5 }),
      num('size', 'Size', 100, [20, 200], '%'),
      num('zoom', 'Pulls in', 30, [0, 100], '%'),
      ...centerParams(),
      overlapParam(),
      blurParam(),
    ],
    pass: inMotion(`${OVERLAP}vec4 shot(float t) {
      vec2 at = vec2(u_cx, u_cy) / 100.0, v = (uv - at) * aspect();
      float k = 0.5 - 0.5 * cos(2.0 * PI * t), near = max(0.0, 1.0 - length(v) / (u_size / 100.0));
      v = turn(v, u_turns * near * near * k * (uIn > 0.5 ? -1.0 : 1.0)) * (1.0 + u_zoom / 100.0 * 2.0 * near * k);
      return texture(T, mirrored(at + v / aspect())) * overlap();
    }`),
  },
  {
    type: 'ripple',
    name: 'Water Ripple',
    about: 'A drop falls, and the next clip shows behind the rings',
    params: [
      num('height', 'Height of the waves', 100, [10, 400], '%'),
      num('size', 'Width of the waves', 100, [20, 400], '%'),
      whole('count', 'Waves', 4, [1, 14]),
      percent('shine', 'Shine', 50),
      percent('soft', 'Soft edge', 25),
      ...centerParams(),
    ],
    pass: {
      body: `${FROM_CENTER}void main() {
      vec2 v = centered(); float w = 0.09 * u_size / 100.0, train = w * u_count, r = length(v);
      float x = mix(-0.01, farthest() + train, p) - r; // how far behind the first ring
      float in0 = clamp(x / train, 0.0, 1.0), hump = sin(in0 * PI) * step(0.0, x) * step(x, train);
      float wave = sin(x / w * 2.0 * PI) * hump;
      vec2 q = uv - v / max(r, 1e-3) / aspect() * wave * 0.035 * u_height / 100.0;
      vec4 s = texture(T, mirrored(q));
      s.rgb = min(s.rgb * (1.0 + wave * u_shine / 100.0 * 0.5) + max(wave, 0.0) * u_shine / 100.0 * 0.08 * s.a, 1.0);
      float soft = max(u_soft / 100.0, 0.02) * 0.5;
      o = s * share(p >= 1.0 ? 1.0 : p <= 0.0 ? 0.0 : smoothstep(0.5 - soft, 0.5 + soft, in0));
    }`,
    },
  },
  {
    type: 'liquid',
    name: 'Liquid',
    about: 'The picture melts into flowing liquid and sets as the next clip',
    params: [
      num('amount', 'Flow', 100, [10, 400], '%'),
      num('size', 'Size of the swirls', 100, [20, 400], '%'),
      num('speed', 'Speed', 100, [0, 400], '%'),
      percent('split', 'Color split', 15),
      overlapParam(55),
    ],
    pass: {
      body: `${OVERLAP}void main() {
      vec2 v = high(uv) * 3.0 / (u_size / 100.0); float go = p * u_speed / 60.0, k = swell();
      vec2 a = vec2(cloud(v + vec2(0.0, go)), cloud(v + vec2(5.2, -go))) - 0.5;
      vec2 b = vec2(cloud(v + 3.0 * a + vec2(1.7, go)), cloud(v + 3.0 * a + vec2(8.3, -go))) - 0.5;
      vec2 d = b * 0.7 * k * u_amount / 100.0, off = d * u_split / 100.0 * 0.4;
      vec2 q = uv + (uIn > 0.5 ? -d : d);
      vec4 s = texture(T, mirrored(q));
      if (u_split > 0.0) { s.r = texture(T, mirrored(q + off)).r; s.b = texture(T, mirrored(q - off)).b; }
      o = vec4(min(s.rgb, vec3(1.0)), s.a) * overlap();
    }`,
    },
  },
  {
    type: 'kaleido',
    name: 'Kaleidoscope',
    about: 'Folds up into mirrors and unfolds as the next clip',
    params: [
      whole('sides', 'Mirrors', 6, [2, 24]),
      num('turns', 'Turns', 90, [-720, 720], '°', { step: 5 }),
      num('zoom', 'Zoom', 30, [0, 200], '%'),
      ...centerParams(),
      overlapParam(30),
    ],
    pass: {
      body: `${OVERLAP}void main() {
      vec2 at = vec2(u_cx, u_cy) / 100.0, v = (uv - at) * aspect();
      float k = smoothstep(0.0, 1.0, mid()), part = PI / u_sides, r = length(v);
      float a = atan(v.y, v.x) + radians(u_turns) * (uIn > 0.5 ? p - 1.0 : p);
      float whole = floor(a / (2.0 * part)), b = abs(a - (whole + 0.5) * 2.0 * part);
      vec2 folded = vec2(cos(b), sin(b)) * r;
      float edge = smoothstep(0.0, 0.12, r / length(aspect()) - 1.0 + k * 1.3); // folds from the corners inward
      vec2 q = mix(turn(v, u_turns * (uIn > 0.5 ? p - 1.0 : p)), folded, edge);
      o = texture(T, mirrored(at + q / (1.0 + u_zoom / 100.0 * k) / aspect())) * overlap();
    }`,
    },
  },
  {
    type: 'pixels',
    name: 'Big Pixels',
    about: 'The picture breaks down into squares that grow, then shrink into the next clip',
    params: [
      num('size', 'Largest square', 120, [8, 500], 'px', { step: 1 }),
      whole('steps', 'Steps', 9, [2, 30]),
      percent('gap', 'Gaps', 0),
      percent('round', 'Round', 0),
      overlapParam(30),
    ],
    pass: {
      mip: true,
      body: `${OVERLAP}void main() {
      float k = floor(mid() * u_steps + 0.5) / u_steps, size = max(1.0, pow(u_size * uPx, k));
      if (size < 1.5) { o = texture(T, uv) * overlap(); return; }
      vec2 v = (uv - 0.5) * uRes / size, c = floor(v) + 0.5, q = abs(v - c) * 2.0;
      vec4 s = textureLod(T, clamp(c * size / uRes + 0.5, 0.0, 1.0), max(0.0, log2(size) - 1.0));
      float round = u_round / 100.0, far = mix(max(q.x, q.y), length(q), round), room = 1.0 - u_gap / 200.0 * k;
      float edge = 2.0 / size;
      s.rgb *= 1.0 - smoothstep(room, room + edge, far) * step(0.01, u_gap + u_round) * k;
      o = s * overlap();
    }`,
    },
  },
  {
    type: 'bubble',
    name: 'Bubble',
    about: 'The next clip swells up inside a glass bubble',
    params: [
      num('bulge', 'Bulge', 60, [0, 100], '%'),
      percent('shine', 'Shine', 60),
      percent('split', 'Color split', 30),
      num('edge', 'Rim', 40, [0, 100], '%'),
      ...centerParams(),
    ],
    pass: {
      body: `${FROM_CENTER}void main() {
      vec2 v = centered(); float e = ease(p), big = e * farthest() * 1.12, r = length(v) / max(big, 1e-4);
      float in0 = clamp((big - length(v)) * uRes.y + 0.5, 0.0, 1.0) * step(1e-3, e), calm = 1.0 - smoothstep(0.7, 1.0, e);
      float rim = smoothstep(1.0 - 0.5 * max(u_edge, 1.0) / 100.0, 1.0, r) * calm;
      if (uIn < 0.5) {
        float shade = exp(-max(length(v) - big, 0.0) * 20.0) * 0.35 * u_edge / 100.0 * min(1.0, e * 12.0) * calm;
        o = texture(T, uv) * (1.0 - in0); o.rgb *= 1.0 - shade; return;
      }
      float bend = mix(1.0, 0.45 + 0.55 * pow(min(r, 1.0), 3.0), u_bulge / 100.0 * calm);
      vec2 at = vec2(u_cx, u_cy) / 100.0, d = v / aspect() * bend, off = d * rim * u_split / 100.0 * 0.25;
      vec4 s = texture(T, mirrored(at + d));
      s.r = texture(T, mirrored(at + d + off)).r; s.b = texture(T, mirrored(at + d - off)).b;
      s.rgb *= 1.0 - rim * 0.55 * u_edge / 100.0;
      float spot = exp(-length(v / max(big, 1e-4) - vec2(-0.42, -0.5)) * 9.0) + rim * 0.35 * smoothstep(0.2, -1.0, v.y / max(big, 1e-4));
      s.rgb = min(s.rgb + spot * u_shine / 100.0 * calm, 1.0) ;
      o = vec4(s.rgb, 1.0 > s.a && s.a <= 0.0 ? max(s.r, max(s.g, s.b)) : s.a) * in0;
    }`,
    },
  },
  {
    type: 'prism',
    name: 'Prism',
    about: 'The colors come apart and meet again on the next clip',
    dirs: true,
    params: [
      num('amount', 'Distance', 100, [5, 400], '%'),
      degrees('spin', 'Turns', 0, [-360, 360]),
      num('zoom', 'Zoom', 10, [0, 100], '%'),
      percent('smooth', 'Smooth rainbow', 60),
      overlapParam(50),
    ],
    pass: {
      body: `${OVERLAP}void main() {
      float k = mid(); vec2 d = turn(uDir, u_spin * p) * 0.12 * k * u_amount / 100.0 / aspect();
      vec2 q = 0.5 + (uv - 0.5) / (1.0 + u_zoom / 100.0 * k);
      vec3 c = vec3(0.0), sum = vec3(0.0); float a = 0.0;
      for (int i = 0; i < 21; i++) {
        float x = float(i) / 10.0 - 1.0; // -1 red, 0 green, 1 blue
        vec3 w = max(vec3(0.0), 1.0 - abs(x - vec3(-0.7, 0.0, 0.7)) * mix(9.0, 1.45, u_smooth / 100.0));
        vec4 s = texture(T, mirrored(q + d * x));
        c += s.rgb * w; sum += w; a = max(a, s.a);
      }
      o = vec4(c / sum, a) * overlap();
    }`,
    },
  },
  {
    type: 'jump',
    name: 'Light Speed',
    about: 'Stretches into streaks of light and comes out at the next clip',
    params: [
      num('amount', 'Length of the streaks', 100, [10, 300], '%'),
      num('shine', 'Brightness', 100, [0, 400], '%'),
      color('tone', 'Color of the light', '#a8c8ff'),
      degrees('spin', 'Turns', 20, [-180, 180]),
      ...centerParams(),
      overlapParam(30),
    ],
    pass: {
      mip: true,
      body: `${OVERLAP}${FROM_CENTER}void main() {
      vec2 at = vec2(u_cx, u_cy) / 100.0, v = centered(); float k = pow(mid(), 1.5), r = length(v), a = atan(v.y, v.x);
      vec4 c = vec4(0.0); float w = 0.0;
      for (int i = 0; i < 40; i++) {
        float x = (float(i) + hash(uv * uRes)) / 40.0, z = 1.0 - x * 0.85 * k * min(1.0, u_amount / 100.0) ;
        vec4 s = textureLod(T, mirrored(at + turn(v, u_spin * k * x) * z / aspect()), 2.0 * k);
        float b = 1.0 + 6.0 * k * pow(lum(s.rgb), 3.0) * u_shine / 100.0; c += s * b; w += mix(b, 1.0, 0.25 * k);
      }
      c /= w;
      float ray = pow(noise(vec2(a * 40.0, 1.0)) * noise(vec2(a * 95.0, 4.0)), 2.5) * smoothstep(0.05, 0.5, r)
        * (0.6 + 0.4 * sin(p * 30.0 - r * 9.0 + 20.0 * hash(vec2(floor(a * 40.0), 2.0)))) * max(u_amount / 100.0, 0.3);
      vec4 s = vec4(min(c.rgb, vec3(1.0)), min(c.a, 1.0));
      o = s * overlap() + light(u_tone * min(ray * 5.0 * k * u_shine / 100.0, 1.0)) * extra();
    }`,
    },
  },
  {
    type: 'shatter',
    name: 'Shatter',
    about: 'The picture cracks like glass and the pieces fly off',
    params: [
      whole('count', 'Pieces', 9, [3, 30]),
      num('fly', 'Fly towards you', 100, [0, 300], '%'),
      degrees('turn', 'Turn', 70, [0, 360]),
      percent('crack', 'Cracks first', 25),
      percent('shine', 'Shine', 60),
      whole('seed', 'Another pattern', 1, [1, 50]),
      ...centerParams(),
    ],
    pass: {
      body: `${FROM_CENTER}
      vec2 seedOf(vec2 c) { return c + 0.12 + 0.76 * vec2(hash(c + u_seed * 7.1), hash(c + 40.0 + u_seed * 3.3)); }
      vec4 piece(vec2 v) { // the nearest middle, and how far its border is
        vec2 c = floor(v), best = vec2(0.0); float near = 99.0, edge = 99.0;
        for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
          vec2 m = seedOf(c + vec2(x, y)); float d = distance(v, m);
          if (d < near) { near = d; best = m; }
        }
        for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
          vec2 m = seedOf(c + vec2(x, y)), d = m - best;
          if (dot(d, d) > 1e-6) edge = min(edge, dot(0.5 * (m + best) - v, normalize(d)));
        }
        return vec4(best, edge, near);
      }
      void main() {
      float wait = u_crack / 100.0 * 0.6, e = clamp((p - wait) / (1.0 - wait), 0.0, 1.0);
      vec2 mid0 = vec2(u_cx, u_cy) / 100.0, v = centered();
      vec4 a = piece(v / (1.0 + e * e * u_fly / 100.0 * 1.5) * u_count);
      float r = length(a.xy / u_count) / farthest(), own = hash(a.xy + 5.0);
      float gone = clamp((e * 1.75 - r * 0.45 - own * 0.3), 0.0, 1.0), k = gone * gone * (3.0 - 2.0 * gone);
      float z = 1.0 - k; // each piece shrinks away on its own spot
      vec2 at = v / (1.0 + e * e * u_fly / 100.0 * 1.5) * u_count, q = a.xy + turn(at - a.xy, u_turn * (own - 0.5) * 2.0 * k) / max(z, 1e-3);
      vec4 b = piece(q);
      float here = distance(a.xy, b.xy) < 1e-3 && z > 0.001 ? clamp(b.z / u_count * uRes.y * z + 0.5 + step(gone, 0.0), 0.0, 1.0) : 0.0;
      if (p <= 0.0) here = 1.0;
      if (p >= 1.0) here = 0.0;
      if (uIn > 0.5) { o = texture(T, uv) * (1.0 - here); return; }
      vec4 s = texture(T, mirrored(mid0 + q / u_count / aspect()));
      float spread = smoothstep(0.0, 1.0, p / max(wait, 0.05) * 1.3 - r), line = 1.0 - smoothstep(0.0, 0.035, b.z);
      s.rgb = min(s.rgb * (1.0 + (own - 0.5) * k * 1.2 * u_shine / 100.0)
        + (line * 0.6 + pow(own, 6.0) * sin(PI * gone)) * spread * u_shine / 100.0 * s.a, 1.0);
      o = s * here;
    }`,
    },
  },
];
