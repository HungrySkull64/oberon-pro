'use strict';
// Transitions that uncover the next clip along a line or around a point.

// A point from the picked center, in frame heights, and how far the farthest corner is.
const FROM_CENTER = `
vec2 centered() { return (uv - vec2(u_cx, u_cy) / 100.0) * aspect(); }
float farthest() { return length(max(vec2(u_cx, u_cy) / 100.0, 1.0 - vec2(u_cx, u_cy) / 100.0) * aspect()); }
`;

const hasPoints = ({ shape }) => ['star', 'flower', 'sides'].includes(shape);

const WIPE_TRANSITIONS = [
  {
    type: 'wipe',
    name: 'Wipe',
    about: 'A soft edge uncovers the next clip',
    dirs: true,
    params: [
      ...edgeParams(6),
      degrees('tilt', 'Tilt', 0, [-80, 80]),
      pick('edge', 'Edge', 'straight', [
        ['straight', 'Straight'],
        ['wavy', 'Wavy'],
        ['zigzag', 'Zigzag'],
        ['steps', 'Steps'],
      ]),
      { ...num('deep', 'Edge depth', 12, [1, 60], '%'), shown: (now) => now.edge !== 'straight' },
      { ...whole('count', 'Edge repeats', 8, [1, 40]), shown: (now) => now.edge !== 'straight' },
    ],
    pass: uncovering(
      `float field() {
      vec2 d = u_tilt == 0.0 ? uDir : turn(uDir, u_tilt);
      float s = along(vec2(-d.y, d.x)) * u_count, f = along(d), a = u_deep / 100.0, k = 0.0;
      if (u_edge == 0.0) return f;
      if (u_edge == 1.0) k = 0.5 + 0.5 * sin(s * 2.0 * PI);
      if (u_edge == 2.0) k = abs(fract(s) * 2.0 - 1.0);
      if (u_edge == 3.0) k = mod(floor(s), 2.0);
      return (f + k * a) / (1.0 + a);
    }`,
      'ease',
    ),
  },
  {
    type: 'circle',
    name: 'Circle',
    about: 'The next clip opens up in a circle',
    params: [
      ...centerParams(),
      ...edgeParams(1),
      percent('oval', 'Fits the frame', 0),
      whole('rings', 'Rings', 1, [1, 8]),
    ],
    pass: uncovering(`${FROM_CENTER}float field() {
      vec2 v = centered(), c = vec2(u_cx, u_cy) / 100.0;
      float round = length(v) / farthest();
      vec2 e = (uv - c) / max(c, 1.0 - c);
      float r = min(1.0, mix(round, length(e) / 1.4143, u_oval / 100.0)) * u_rings;
      return u_rings < 1.5 ? r : (fract(r * 0.9999) + floor(r * 0.9999) * 0.35) / (1.0 + (u_rings - 1.0) * 0.35);
    }`),
  },
  {
    type: 'shape',
    name: 'Shape',
    about: 'Opens as a heart, a star, a flower and more, one or many',
    params: [
      pick('shape', 'Shape', 'heart', [
        ['heart', 'Heart'],
        ['star', 'Star'],
        ['flower', 'Flower'],
        ['sides', 'Even sides'],
        ['box', 'Box'],
        ['diamond', 'Diamond'],
        ['cross', 'Cross'],
      ]),
      { ...whole('points', 'Points or sides', 5, [3, 16]), shown: hasPoints },
      { ...num('deep', 'How pointed', 55, [0, 90], '%'), shown: (now) => now.shape !== 'sides' && hasPoints(now) },
      degrees('turn', 'Turned', 0),
      degrees('spin', 'Spins while opening', 0, [-360, 360]),
      whole('many', 'How many', 1, [1, 12]),
      ...centerParams(),
      ...edgeParams(0.5),
    ],
    // size() is how big the shape must be to reach a spot; the largest one along the
    // border is when it fills the frame.
    pass: uncovering(`${FROM_CENTER}
    float size(vec2 v) {
      if (u_shape == 0.0) return length(vec2(v.x * 1.1, -v.y - 0.75 * abs(v.x)));
      if (u_shape == 4.0) return max(abs(v.x), abs(v.y));
      if (u_shape == 5.0) return abs(v.x) + abs(v.y);
      if (u_shape == 6.0) { vec2 a = abs(v); return min(max(a.x, a.y * 2.8), max(a.y, a.x * 2.8)); }
      float r = length(v), part = PI / u_points, a = abs(mod(atan(v.x, -v.y) + part, 2.0 * part) - part);
      if (u_shape == 2.0) return r / (1.0 - u_deep / 160.0 * (0.5 - 0.5 * cos(a * u_points)));
      float k = u_shape == 3.0 ? cos(part) : cos(part) * (1.0 - u_deep / 100.0);
      vec2 b = k * vec2(cos(part), sin(part)), n = vec2(b.y, 1.0 - b.x);
      return r * dot(vec2(cos(a), sin(a)), n) / n.x;
    }
    float field() {
      float deg = -(u_turn + u_spin * (gently(p) - 1.0));
      vec2 v = centered(), lo = -vec2(u_cx, u_cy) / 100.0 * aspect(), hi = lo + aspect();
      if (u_many > 1.5) {
        v = (fract(high(uv) * u_many + 0.5) - 0.5) / u_many;
        lo = vec2(-0.5 / u_many); hi = -lo;
      }
      float most = 0.0;
      for (int i = 0; i <= 8; i++) {
        vec2 q = mix(lo, hi, float(i) / 8.0);
        most = max(most, max(max(size(turn(vec2(q.x, lo.y), deg)), size(turn(vec2(q.x, hi.y), deg))),
          max(size(turn(vec2(lo.x, q.y), deg)), size(turn(vec2(hi.x, q.y), deg)))));
      }
      return size(turn(v, deg)) / most;
    }`),
  },
  {
    type: 'clock',
    name: 'Clock Sweep',
    about: 'Hands sweep round and uncover the next clip',
    params: [
      whole('hands', 'Hands', 1, [1, 12]),
      degrees('from', 'Starts at', 0),
      pick('way', 'Turns', 'right', [
        ['right', 'Clockwise'],
        ['left', 'Counterclockwise'],
        ['both', 'Both ways'],
      ]),
      degrees('twist', 'Bent hands', 0, [-360, 360]),
      ...centerParams(),
      ...edgeParams(1),
    ],
    pass: uncovering(`${FROM_CENTER}float field() {
      vec2 v = centered();
      float a = atan(v.x, -v.y) / (2.0 * PI) - u_from / 360.0 + length(v) / farthest() * u_twist / 360.0;
      float f = fract(a * u_hands);
      if (u_way == 1.0) return 1.0 - f;
      return u_way == 2.0 ? 1.0 - abs(f * 2.0 - 1.0) : f;
    }`),
  },
  {
    type: 'spiral',
    name: 'Spiral',
    about: 'Winds outward around a point',
    params: [
      whole('turns', 'Turns', 3, [1, 14]),
      pick('way', 'Winds', 'right', [
        ['right', 'Clockwise'],
        ['left', 'Counterclockwise'],
      ]),
      degrees('from', 'Starts at', 0),
      ...centerParams(),
      ...edgeParams(1),
    ],
    pass: uncovering(`${FROM_CENTER}float field() {
      vec2 v = centered();
      float a = fract((atan(v.x, -v.y) * (u_way == 0.0 ? 1.0 : -1.0)) / (2.0 * PI) - u_from / 360.0);
      float ring = max(0.0, floor(length(v) / farthest() * u_turns * 0.9999 - a + 1.0));
      return (ring + a) / (u_turns + 1.0);
    }`),
  },
  {
    type: 'blinds',
    name: 'Blinds',
    about: 'Strips open side by side',
    dirs: true,
    params: [
      whole('count', 'Strips', 8, [2, 40]),
      degrees('tilt', 'Tilt', 0, [-80, 80]),
      percent('stagger', 'One after another', 25),
      pick('way', 'Strips open', 'same', [
        ['same', 'All the same way'],
        ['turns', 'By turns'],
        ['middle', 'From their middle'],
      ]),
      ...edgeParams(2),
    ],
    pass: uncovering(`float field() {
      float x = along(turn(uDir, u_tilt)) * u_count * 0.9999, i = floor(x), f = fract(x), g = u_stagger / 100.0;
      if (u_way == 1.0 && mod(i, 2.0) == 1.0) f = 1.0 - f;
      if (u_way == 2.0) f = abs(f * 2.0 - 1.0);
      return (f + g * i) / (1.0 + g * (u_count - 1.0));
    }`),
  },
  {
    type: 'torn',
    name: 'Torn Paper',
    about: 'The picture is torn off like paper, white edge and all',
    dirs: true,
    params: [
      color('tone', 'Paper', '#f4f0e6'),
      num('strip', 'Torn edge', 5, [0, 25], '%'),
      percent('rough', 'Ragged', 50),
      degrees('tilt', 'Tilt', 12, [-60, 60]),
      percent('shade', 'Shadow', 60),
      blurParam(),
    ],
    pass: inMotion(`vec4 shot(float t) {
      vec2 d = turn(uDir, u_tilt), side = vec2(-d.y, d.x), v = high(uv);
      float s = dot(v, side), rag = (cloud(vec2(s * 5.0, 2.0)) - 0.5) * 0.22 + (noise(vec2(s * 55.0, 5.0)) - 0.5) * 0.02;
      float fine = (cloud(vec2(s * 17.0, dot(v, d) * 3.0 + 9.0)) - 0.5) * 0.12, r = u_rough / 100.0;
      float strip = u_strip / 100.0, e = gently(t);
      float x = mix(-0.2, 1.25 + strip, e) - along(d) + rag * r; // past 0: torn away here
      float gone = smoothstep(0.0, 0.003, x), paper = smoothstep(0.0, 0.003, x + (strip + fine * r) * step(0.001, strip));
      float ends = smoothstep(0.0, 0.03, t) * smoothstep(1.0, 0.97, t);
      if (uIn > 0.5) {
        vec4 below = texture(T, uv);
        below.rgb *= 1.0 - exp(-max(x, 0.0) * 14.0) * u_shade / 100.0 * ends;
        return below * gone;
      }
      vec4 page = texture(T, uv);
      float grain = 0.93 + 0.07 * noise(v * 220.0);
      page = mix(page, vec4(u_tone * grain, 1.0) * page.a, paper * ends);
      return page * (1.0 - gone);
    }`),
  },
];
