'use strict';
// Transitions in which the pictures slide, zoom, turn and fall.

const bounceParam = (v = 0) => percent('bounce', 'Bounce', v);
const ARRIVE = 'float arrive(float t) { return mix(ease(t), bounced(t), u_bounce / 100.0); }\n';

const CAMERA_TRANSITIONS = [
  {
    type: 'slide',
    name: 'Slide Over',
    about: 'The next clip slides in on top',
    dirs: true,
    params: [
      bounceParam(),
      percent('shadow', 'Shadow', 0),
      num('shrink', 'Clip below shrinks', 0, [0, 60], '%'),
      percent('dim', 'Clip below darkens', 0),
      blurParam(),
    ],
    pass: inMotion(`${ARRIVE}vec4 shot(float t) {
      float e = arrive(t);
      if (uIn > 0.5) return inside(T, uv + uDir * (1.0 - e));
      if (uAlone > 0.5) return inside(T, uv - uDir * e);
      vec2 q = uv + uDir * (1.0 - e), k = step(vec2(0.0), q) * step(q, vec2(1.0)); // covered by the one sliding in
      vec2 off = max(max(-q, q - 1.0), 0.0) * aspect();
      vec4 s = framed((uv - 0.5) / (1.0 - u_shrink / 100.0 * e) + 0.5);
      s.rgb *= (1.0 - u_dim / 100.0 * e) * (1.0 - u_shadow / 100.0 * 0.8 * exp(-(off.x + off.y) * 14.0) * min(1.0, e * 9.0));
      return s * (1.0 - k.x * k.y);
    }`),
  },
  {
    type: 'push',
    name: 'Push',
    about: 'The next clip pushes this one out',
    dirs: true,
    params: [
      bounceParam(),
      num('gap', 'Gap', 0, [0, 50], '%'),
      { ...color('tone', 'Color of the gap', '#0b0b12'), shown: (now) => now.gap > 0 },
      num('bend', 'Bends', 0, [-100, 100], '%'),
      blurParam(),
    ],
    pass: inMotion(`${ARRIVE}vec4 shot(float t) {
      float side = dot(uv - 0.5, vec2(-uDir.y, uDir.x)) * 2.0;
      float e = arrive(t), g = 1.0 + u_gap / 100.0;
      e += u_bend / 100.0 * 0.3 * (1.0 - side * side) * sin(PI * t) * (1.0 - e) * 2.0;
      e = clamp(e, 0.0, 1.0);
      vec2 a = uv - uDir * e * g, b = uv + uDir * (1.0 - e) * g;
      vec4 s = inside(T, uIn > 0.5 ? b : a);
      if (u_gap > 0.0 && extra() > 0.5) {
        vec2 k = step(vec2(0.0), a) * step(a, vec2(1.0)), j = step(vec2(0.0), b) * step(b, vec2(1.0));
        s += vec4(u_tone, 1.0) * (1.0 - max(k.x * k.y, j.x * j.y));
      }
      return s;
    }`),
  },
  {
    type: 'whip',
    name: 'Whip',
    about: 'A fast blurred camera swing',
    dirs: true,
    params: [
      num('blur', 'Blur', 45, [0, 150], '%'),
      whole('swings', 'Pictures passing by', 1, [1, 8]),
      percent('wobble', 'Wobble', 0),
      percent('split', 'Color split', 0),
    ],
    pass: {
      mip: true,
      body: `void main() {
      float e = ease(p), len = sin(PI * p) * u_blur / 100.0, n = u_swings;
      vec2 side = vec2(-uDir.y, uDir.x) * sin(p * 19.0) * mid() * u_wobble / 100.0 * 0.08;
      vec4 c = vec4(0.0);
      for (int i = 0; i < 32; i++) {
        vec2 q = uv + side + uDir * (-e * n + len * ((float(i) + 0.5) / 32.0 - 0.5));
        float at = floor(dot(uDir.x + uDir.y < 0.0 ? q : 1.0 - q, abs(uDir))); // which picture passes here
        float k = share(step(n * 0.5 + 0.01, at + 0.02 * step(1.5, n)));
        vec2 r = mirrored(uIn > 0.5 ? q + uDir * n : q), d = uDir * u_split / 100.0 * 0.05 * mid();
        float lod = max(0.0, log2(max(len, 1e-4) * uRes.x / 32.0));
        vec4 s = textureLod(T, r, lod);
        if (u_split > 0.0) { s.r = textureLod(T, mirrored(r + d), lod).r; s.b = textureLod(T, mirrored(r - d), lod).b; }
        c += s * k;
      }
      o = c / 32.0;
    }`,
    },
  },
  {
    type: 'zoom',
    name: 'Zoom Through',
    about: 'Rushes forward into the next clip',
    params: [
      pick('way', 'Goes', 'in', [
        ['in', 'Forward'],
        ['out', 'Backward'],
      ]),
      num('amount', 'Zoom', 160, [10, 600], '%'),
      num('blur', 'Blur', 30, [0, 100], '%'),
      degrees('spin', 'Turns', 0, [-360, 360]),
      percent('split', 'Color split', 0),
      ...centerParams(),
    ],
    pass: {
      mip: true,
      body: `void main() {
      float e = ease(p), big = 1.0 + u_amount / 100.0, small = 1.0 / (1.0 + u_amount * 0.0076389);
      float z = u_way == 0.0 ? (uIn > 0.5 ? mix(small, 1.0, e) : mix(1.0, big, e))
        : (uIn > 0.5 ? mix(big, 1.0, e) : mix(1.0, small, e));
      float len = sin(PI * p) * u_blur / 100.0, deg = u_spin * (uIn > 0.5 ? e - 1.0 : e);
      vec2 at = vec2(u_cx, u_cy) / 100.0, v = uv - at;
      if (deg != 0.0) v = turn(v * aspect(), -deg) / aspect();
      vec4 c = vec4(0.0);
      for (int i = 0; i < 24; i++) {
        float x = 1.0 + len * ((float(i) + 0.5) / 24.0 - 0.5), d = u_split / 100.0 * 0.12 * mid();
        float lod = max(0.0, log2(max(len, 1e-4) * uRes.x / 48.0));
        vec4 s = textureLod(T, mirrored(at + v / z * x), lod);
        if (d > 0.0) {
          s.r = textureLod(T, mirrored(at + v / z * x * (1.0 + d)), lod).r;
          s.b = textureLod(T, mirrored(at + v / z * x * (1.0 - d)), lod).b;
        }
        c += s;
      }
      o = c / 24.0 * seen(0.3, 0.7);
    }`,
    },
  },
  {
    type: 'spin',
    name: 'Spin',
    about: 'The camera spins round and lands on the next clip',
    params: [
      num('turns', 'Turns', 180, [-1080, 1080], '°', { step: 5 }),
      num('zoom', 'Zoom', 40, [0, 200], '%'),
      ...centerParams(),
      overlapParam(25),
      blurParam(70),
    ],
    pass: inMotion(`${OVERLAP}vec4 shot(float t) {
      float e = ease(t), z = 1.0 + u_zoom / 100.0 * sin(PI * t);
      vec2 at = vec2(u_cx, u_cy) / 100.0, v = (uv - at) * aspect();
      return texture(T, mirrored(at + turn(v / z, -u_turns * (uIn > 0.5 ? e - 1.0 : e)) / aspect())) * overlap();
    }`),
  },
  {
    type: 'squeeze',
    name: 'Squeeze',
    about: 'The next clip squeezes this one to the side',
    dirs: true,
    params: [percent('amount', 'Squeezed', 100), bounceParam(20), blurParam()],
    pass: inMotion(`${ARRIVE}vec4 shot(float t) {
      float e = arrive(t), x = across(), a = u_amount / 100.0;
      float edge = e <= 0.0 ? 0.0 : clamp((x - 1.0 + e) * abs(dot(uDir, uRes)) + 0.5, 0.0, 1.0);
      float q = uIn > 0.5 ? mix(x - 1.0 + e, (x - 1.0 + e) / max(e, 1e-4), a)
        : mix(x + e, x / max(1.0 - e, 1e-4), a);
      return texture(T, uv - uDir * (clamp(q, 0.0, 1.0) - x)) * share(edge);
    }`),
  },
  {
    type: 'shake',
    name: 'Hard Shake',
    about: 'The camera is knocked, and the next clip is there',
    params: [
      num('amount', 'Shake', 100, [5, 300], '%'),
      num('speed', 'Speed', 100, [20, 300], '%'),
      num('tilt', 'Tilts', 6, [0, 45], '°'),
      num('zoom', 'Zoom', 12, [0, 100], '%'),
      percent('split', 'Color split', 25),
      overlapParam(4),
      blurParam(60),
    ],
    pass: inMotion(`${OVERLAP}vec4 shot(float t) {
      float k = pow(sin(PI * t), 2.0), x = t * 16.0 * u_speed / 100.0;
      vec2 move = (vec2(noise(vec2(x, 1.0)), noise(vec2(x, 8.0))) - 0.5) * 0.45 * k * u_amount / 100.0;
      vec2 v = turn(high(uv), (noise(vec2(x, 15.0)) - 0.5) * 2.0 * u_tilt * k) / (1.0 + u_zoom / 100.0 * k);
      vec2 q = mirrored(unhigh(v + move)), d = move * u_split / 100.0 * 0.3;
      vec4 s = texture(T, q);
      if (u_split > 0.0) { s.r = texture(T, mirrored(q + d)).r; s.b = texture(T, mirrored(q - d)).b; }
      return vec4(min(s.rgb, vec3(1.0)), s.a) * overlap();
    }`),
  },
  {
    type: 'roll',
    name: 'Film Roll',
    about: 'The film slips in the projector and rolls on to the next clip',
    dirs: true,
    params: [
      whole('rolls', 'Frames rolling by', 3, [1, 12]),
      num('gap', 'Line between frames', 6, [0, 30], '%'),
      color('tone', 'Line color', '#0b0b12'),
      percent('jitter', 'Jitter', 30),
      blurParam(50),
    ],
    pass: inMotion(
      `vec4 shot(float t) {
      float n = u_rolls * 2.0 - 1.0, g = 1.0 + u_gap / 100.0;
      float x = dot(uv - 0.5, -uDir) + 0.5 + ease(t) * n * g;
      float i = floor(x / g), q = x - i * g;
      vec2 side = vec2(-uDir.y, uDir.x) * (hash(vec2(floor(t * 24.0), 3.0)) - 0.5) * 0.08 * u_jitter / 100.0 * sin(PI * t);
      if (q > 1.0) return vec4(u_tone, 1.0) * extra();
      return texture(T, mirrored(uv + side - uDir * (q - dot(uv - 0.5, -uDir) - 0.5))) * share(mod(i, 2.0));
    }`,
      0.08,
    ),
  },
];
