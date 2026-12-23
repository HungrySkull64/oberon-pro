'use strict';
// Transitions made of fades, focus and light.

const dipParams = [
  num('hold', 'Stays', 0, [0, 90], '%'),
  num('edges', 'Edges first', 0, [-100, 100], '%'),
  percent('burn', 'Burns bright', 0),
];
const throughColor = (c) => ({
  body: `void main() {
  float cut = uIn > 0.5 ? step(0.5, p) : 1.0 - step(0.5, p), k = 1.0 - abs(2.0 * p - 1.0);
  if (uAlone > 0.5) { cut = 1.0; k = uIn > 0.5 ? 1.0 - p : p; }
  k = min(1.0, k / (1.0 - u_hold / 100.0));
  float far = length(uv - 0.5) / 0.7072, first = abs(u_edges) / 100.0;
  k = clamp(k * (1.0 + first) - first * (u_edges > 0.0 ? 1.0 - far : far), 0.0, 1.0);
  vec4 s = texture(T, uv);
  if (u_burn > 0.0) s = re(un(s) * (1.0 + k * u_burn / 25.0), s.a);
  o = mix(s, vec4(${c}, 1.0), smoothstep(0.0, 1.0, k)) * cut;
}`,
});

const FADE_TRANSITIONS = [
  {
    type: 'dissolve',
    name: 'Dissolve',
    about: 'Fades in, fades out, or melts one clip into the next',
    params: [
      percent('linger', 'Bright parts linger', 0),
      percent('soft', 'Blurs on the way', 0),
      num('drift', 'Drifts forward', 0, [0, 50], '%'),
    ],
    // Left as it is, a dissolve needs no shader.
    plain: (set) => !(set.linger || set.soft || set.drift),
    pass: {
      mip: true,
      body: `${DISC}void main() {
      float w = uIn > 0.5 ? p : 1.0 - p, r = u_soft * 0.7 * uPx * (uAlone > 0.5 ? 1.0 - w : mid());
      float z = 1.0 + u_drift / 100.0 * (uIn > 0.5 ? (p - 1.0) * 0.7 : p);
      vec2 q = mirrored(0.5 + (uv - 0.5) / z);
      vec4 s = r > 0.5 ? disc(q, r, 0.0, vec2(1.0)) : texture(T, q);
      o = s * (1.0 - pow(1.0 - w, 1.0 + 2.5 * u_linger / 100.0 * smoothstep(0.2, 0.9, lum(un(s)))));
    }`,
    },
  },
  {
    type: 'black',
    name: 'Through Black',
    about: 'Dips to black in between',
    params: dipParams,
    pass: throughColor('vec3(0.0)'),
  },
  {
    type: 'white',
    name: 'Through White',
    about: 'Flashes to white in between',
    params: dipParams,
    pass: throughColor('vec3(1.0)'),
  },
  {
    type: 'tint',
    name: 'Through a Color',
    about: 'Dips to any color, or from one color to another',
    params: [color('from', 'First color', '#8b7cff'), color('to', 'Second color', '#3ee6c8'), ...dipParams],
    pass: throughColor('mix(u_from, u_to, smoothstep(0.25, 0.75, p))'),
  },
  {
    type: 'defocus',
    name: 'Defocus',
    about: 'Blurs out of one clip and into the next',
    params: [
      num('size', 'Blur', 70, [5, 200], 'px', { step: 1 }),
      num('shine', 'Lights glow', 100, [0, 400], '%'),
      num('oval', 'Lights stretch', 0, [-90, 90], '%'),
      percent('fringe', 'Color fringe', 0),
    ],
    pass: {
      mip: true,
      body: `${DISC}void main() {
      float r = (uAlone > 0.5 ? (uIn > 0.5 ? 1.0 - p : p) : mid()) * u_size * uPx, w = u_shine * 0.03;
      vec2 shape = vec2(1.0 - max(-u_oval, 0.0) / 100.0, 1.0 - max(u_oval, 0.0) / 100.0);
      vec4 c = disc(uv, max(r, 1e-3), w, shape);
      if (u_fringe > 0.0) {
        vec2 d = vec2(r * u_fringe / 160.0, 0.0) / uRes;
        c.r = disc(uv + d, max(r, 1e-3), w, shape).r; c.b = disc(uv - d, max(r, 1e-3), w, shape).b;
        c.a = max(c.a, max(c.r, c.b));
      }
      o = c * (uAlone > 0.5 ? seen(0.0, 1.0) : seen(0.3, 0.7));
    }`,
    },
  },
  {
    type: 'flash',
    name: 'Camera Flash',
    about: 'Flashes go off, and the next clip is there',
    params: [
      whole('count', 'Flashes', 1, [1, 4]),
      color('tone', 'Color', '#fff6e8'),
      percent('power', 'Brightness', 100),
      percent('glow', 'Afterglow', 45),
    ],
    pass: {
      body: `void main() {
      float cut = share(step(0.5, p)), lit = 0.0, gap = 0.42 / u_count;
      for (float i = 0.0; i < 4.0; i++) {
        if (i >= u_count) break;
        float x = p - 0.5 + i * gap;
        lit = max(lit, (x < 0.0 ? smoothstep(-0.03, 0.0, x) : exp(-x * mix(40.0, 4.0, u_glow / 100.0)))
          * (i > 0.0 ? 0.75 : 1.0));
      }
      lit *= (1.0 - smoothstep(0.75, 1.0, p)) * u_power / 100.0;
      vec4 s = texture(T, uv);
      s = re(un(s) * (1.0 + lit * 3.0), s.a);
      o = s * cut * (1.0 - lit) + vec4(u_tone, 1.0) * lit * (uAlone > 0.5 ? 1.0 : cut);
    }`,
    },
  },
  {
    type: 'blowout',
    name: 'Overexpose',
    about: 'The light grows until only the brightest parts are left, and comes back on the next clip',
    params: [
      num('power', 'Brightness', 100, [10, 250], '%'),
      num('size', 'Glow', 50, [0, 200], 'px', { step: 1 }),
      color('tone', 'Color of the light', '#ffe9c8'),
      overlapParam(50),
    ],
    pass: {
      mip: true,
      body: `${DISC}${OVERLAP}void main() {
      float k = swell(), up = exp2(k * u_power / 28.0);
      vec4 s = texture(T, uv), g = disc(uv, max(u_size * uPx * k, 1e-3), 6.0, vec2(1.0));
      vec3 c = un(s), glow = un(g);
      c = c * (1.0 + (up - 1.0) * c) + u_tone * pow(glow, vec3(2.0)) * (up - 1.0) * 0.5;
      o = re(c, s.a) * overlap();
    }`,
    },
  },
  {
    type: 'leak',
    name: 'Light Leak',
    about: 'Warm light spills over the picture, as if the camera had been opened',
    dirs: true,
    params: [
      color('tone', 'Color', '#ff7a2f'),
      color('tone2', 'Second color', '#ff3c8e'),
      num('power', 'Brightness', 100, [20, 300], '%'),
      num('size', 'Size', 100, [30, 250], '%'),
      percent('streak', 'Streaks', 45),
      overlapParam(60),
    ],
    pass: {
      body: `${OVERLAP}void main() {
      vec2 v = high(uv), side = vec2(-uDir.y, uDir.x);
      vec2 q = vec2(dot(v, uDir) - p * 2.2, dot(v, side) * mix(1.0, 0.25, u_streak / 100.0)) / (u_size / 100.0);
      float a = cloud(q * 1.6 + 3.0), b = cloud(q * 1.1 + vec2(11.0, p * 1.5));
      float front = exp(-pow((across() - (1.15 - 1.3 * p)) / (0.45 * u_size / 100.0), 2.0));
      vec3 c = u_tone * smoothstep(0.35, 0.85, a + front * 0.3) + u_tone2 * smoothstep(0.4, 0.9, b + front * 0.2);
      c += vec3(1.0, 0.9, 0.7) * pow(front * (a + b), 4.0) * 0.45;
      c *= mid() * u_power / 130.0;
      o = texture(T, uv) * overlap() + light(c) * extra();
    }`,
    },
  },
  {
    type: 'filmburn',
    name: 'Film Burn',
    about: 'The end of a reel: white-hot light eats in from the sides',
    params: [
      color('tone', 'Edge color', '#ff3a10'),
      color('tone2', 'Hot color', '#ffc84a'),
      num('size', 'Size of the spots', 100, [30, 300], '%'),
      percent('sides', 'From the sides', 60),
      percent('flicker', 'Flicker', 40),
    ],
    pass: {
      body: `void main() {
      float k = 1.0 - abs(2.0 * p - 1.0), beat = floor(p * 20.0);
      float n = clamp(cloud(high(uv) * 3.0 / (u_size / 100.0) + vec2(p * 2.0, beat * 0.05 * u_flicker / 100.0))
        * 1.5 - 0.25, 0.0, 1.0);
      n = mix(n, clamp(1.25 - abs(uv.x - 0.5) * 2.2, 0.0, 1.0), u_sides / 100.0 * 0.7);
      float h = k * 1.75 - n - (hash(vec2(beat, 4.0)) - 0.5) * 0.3 * u_flicker / 100.0 * (1.0 - k) * k * 4.0;
      float hot = smoothstep(0.0, 0.3, h);
      vec3 c = mix(u_tone, u_tone2, smoothstep(0.12, 0.42, h));
      c = mix(c, vec3(1.0, 0.98, 0.92), smoothstep(0.35, 0.72, h));
      float cut = share(step(0.5, p));
      o = texture(T, uv) * cut * (1.0 - hot) + vec4(c, 1.0) * hot * (uAlone > 0.5 ? 1.0 : cut);
    }`,
    },
  },
];
