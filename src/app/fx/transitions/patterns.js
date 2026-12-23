'use strict';
// Transitions that uncover the next clip in many pieces.

// In which order the pieces turn: turnOf(c) is 0 to 1 for a piece whose middle is at c
// (0 to 1 over the frame).
const orderParams = (v, mixed) => [
  pick('order', 'Pieces turn', v, [
    ['random', 'In any order'],
    ['across', 'Across the picture'],
    ['middle', 'From the middle'],
    ['edges', 'From the edges'],
  ]),
  percent('mixed', 'Mixed up', mixed),
];
const ORDER = `
float turnOf(vec2 c) {
  c = clamp(c, 0.0, 1.0);
  float any = hash(floor(c * 997.0) + 3.0), f = any;
  if (u_order == 1.0) f = dot(c - 0.5, uDir) / (abs(uDir.x) + abs(uDir.y)) + 0.5;
  if (u_order == 2.0) f = length((c - 0.5) * aspect()) / length(0.5 * aspect());
  if (u_order == 3.0) f = 1.0 - length((c - 0.5) * aspect()) / length(0.5 * aspect());
  return mix(f, any, u_mixed / 100.0);
}
// A piece's own change (0 to 1) after its turn has come.
float inTurn(vec2 c, float own) { float w = u_each / 100.0; return turnOf(c) * (1.0 - w) + own * w; }
`;
const eachParam = (v) => num('each', 'Time for each piece', v, [2, 100], '%');

const PATTERN_TRANSITIONS = [
  {
    type: 'checker',
    name: 'Checkers',
    about: 'Squares turn over to the next clip, one by one',
    dirs: true,
    params: [
      whole('count', 'Squares', 10, [2, 60]),
      pick('grow', 'Each square', 'grows', [
        ['grows', 'Grows'],
        ['closes', 'Closes in'],
        ['slides', 'Fills sideways'],
        ['fades', 'Fades'],
      ]),
      ...orderParams('across', 20),
      eachParam(35),
      ...edgeParams(1),
    ],
    pass: uncovering(`${ORDER}float field() {
      vec2 v = uv * aspect() * u_count / aspect().x, c = floor(v), q = fract(v) - 0.5;
      float own = max(abs(q.x), abs(q.y)) * 2.0;
      if (u_grow == 1.0) own = 1.0 - own;
      if (u_grow == 2.0) own = dot(q, uDir) + 0.5;
      if (u_grow == 3.0) own = 0.5;
      return inTurn((c + 0.5) / (aspect() * u_count / aspect().x), own);
    }`),
  },
  {
    type: 'honeycomb',
    name: 'Honeycomb',
    about: 'Six-sided cells fill with the next clip',
    dirs: true,
    params: [
      whole('count', 'Cells', 12, [3, 50]),
      ...orderParams('middle', 25),
      eachParam(35),
      ...edgeParams(1, { line: 4, tone: '#ffc84a' }),
    ],
    pass: uncovering(`${ORDER}float field() {
      vec2 v = high(uv) * u_count / aspect().x, s = vec2(1.0, 1.7320508);
      vec2 a = mod(v, s) - s * 0.5, b = mod(v - s * 0.5, s) - s * 0.5, q = dot(a, a) < dot(b, b) ? a : b;
      vec2 k = abs(q);
      return inTurn(unhigh((v - q) * aspect().x / u_count), max(dot(k, s * 0.5), k.x) * 2.0);
    }`),
  },
  {
    type: 'dots',
    name: 'Dot Screen',
    about: 'Printed dots grow until they are the next clip',
    dirs: true,
    params: [
      num('size', 'Dot size', 48, [8, 300], 'px', { step: 1 }),
      degrees('angle', 'Angle', 30, [-90, 90]),
      num('each', 'Width of the change', 50, [10, 100], '%'),
      pick('order', 'Dots grow', 'across', [
        ['random', 'All together'],
        ['across', 'Across the picture'],
        ['middle', 'From the middle'],
      ]),
      ...edgeParams(1),
    ],
    pass: uncovering(`float field() {
      vec2 v = turn((uv - 0.5) * uRes, u_angle) / max(u_size * uPx, 2.0), q = abs(fract(v) - 0.5);
      float own = min(length(q), 0.7072) / 0.7072, w = u_each / 100.0;
      if (u_order == 0.0) return own;
      return mix(u_order == 1.0 ? along(uDir) : length(high(uv)) / length(aspect() * 0.5), own, w);
    }`),
  },
  {
    type: 'speckle',
    name: 'Speckle',
    about: 'Grains of the next clip drift in until it is whole',
    params: [
      num('size', 'Grain size', 6, [1, 80], 'px', { step: 1 }),
      percent('clumps', 'In clumps', 55),
      num('wide', 'Clump size', 100, [20, 400], '%'),
      ...edgeParams(4),
    ],
    pass: uncovering(`float field() {
      vec2 c = floor((uv - 0.5) * uRes / max(u_size * uPx, 1.0));
      float big = clamp(cloud(high(uv) * 5.0 / (u_wide / 100.0)) * 1.7 - 0.35, 0.0, 1.0);
      return mix(hash(c + 11.0), big, u_clumps / 100.0);
    }`),
  },
  {
    type: 'brush',
    name: 'Brush Strokes',
    about: 'The next clip is painted on in broad strokes',
    dirs: true,
    params: [
      whole('count', 'Strokes', 5, [1, 16]),
      percent('bristle', 'Bristles', 60),
      percent('stagger', 'One after another', 60),
      pick('way', 'Strokes go', 'turns', [
        ['turns', 'Back and forth'],
        ['same', 'All the same way'],
      ]),
      degrees('tilt', 'Tilt', 8, [-60, 60]),
      ...edgeParams(1.5),
    ],
    pass: uncovering(`float field() {
      vec2 d = turn(uDir, u_tilt);
      float s = along(vec2(-d.y, d.x)), x = along(d), rough = u_bristle / 100.0;
      s = clamp(s + (noise(vec2(x * 7.0, s * 3.0)) - 0.5) * 0.7 * rough / u_count, 0.0, 0.9999) * u_count;
      float i = floor(s), g = u_stagger / 100.0;
      if (u_way == 0.0 && mod(i, 2.0) == 1.0) x = 1.0 - x;
      float hair = noise(vec2(s * 34.0, x * 2.5 + i * 7.0)) * 0.6 + noise(vec2(s * 90.0, x * 5.0)) * 0.4;
      x = (x + hair * rough * 0.35) / (1.0 + rough * 0.35);
      return (x + g * i) / (1.0 + g * (u_count - 1.0));
    }`),
  },
  {
    type: 'ink',
    name: 'Ink Bleed',
    about: 'Drops of ink spread over the paper and become the next clip',
    params: [
      whole('drops', 'Drops', 4, [1, 12]),
      percent('feather', 'How uneven', 60),
      num('size', 'Detail', 100, [30, 300], '%'),
      whole('seed', 'Another pattern', 1, [1, 50]),
      ...edgeParams(5, { line: 3, tone: '#0b0b12' }),
    ],
    pass: uncovering(`float field() {
      float near = 9.0;
      for (float i = 0.0; i < 12.0; i++) {
        if (i >= u_drops) break;
        vec2 at = vec2(hash(vec2(i, u_seed)), hash(vec2(i + 31.0, u_seed))) - 0.5;
        if (u_drops < 1.5) at *= 0.2;
        near = min(near, length(high(uv) - at * aspect() * 0.85) + i * 0.05);
      }
      vec2 v = high(uv) * 7.0 / (u_size / 100.0) + u_seed * 3.7;
      float n = cloud(v + 1.6 * vec2(cloud(v * 0.7), cloud(v * 0.7 + 9.0)));
      float reach = mix(1.15, 0.75, (u_drops - 1.0) / 11.0);
      return mix(near / reach, near / reach * 0.62 + clamp(n * 1.6 - 0.3, 0.0, 1.0) * 0.38, u_feather / 100.0);
    }`),
  },
  {
    type: 'ember',
    name: 'Burn Through',
    about: 'Fire eats holes in the picture, with a glowing edge',
    dirs: true,
    params: [
      color('tone', 'Fire', '#ff5a14'),
      color('tone2', 'Hottest part', '#ffe08a'),
      num('wide', 'Glowing edge', 100, [10, 300], '%'),
      percent('char', 'Charred', 80),
      num('size', 'Size of the holes', 100, [30, 300], '%'),
      percent('across', 'Starts at one side', 30),
    ],
    pass: {
      body: `void main() {
      float n = clamp(cloud(high(uv) * 4.0 / (u_size / 100.0) + 5.0) * 1.7 - 0.35, 0.0, 1.0);
      float f = mix(n, along(uDir), u_across / 100.0 * 0.85), w = 0.05 * u_wide / 100.0;
      float x = gently(p) * (1.02 + w * 5.0) - f - w * 3.0; // past 0: burnt away
      float crisp = (noise(high(uv) * 90.0) - 0.5) * 0.012;
      float gone = smoothstep(0.0, 0.004, x + crisp);
      float dark = smoothstep(-w * 3.0, -w * 0.6, x) * u_char / 100.0;
      float hot = smoothstep(-w * 1.1, 0.0, x + crisp) * (1.0 - gone);
      vec4 s = texture(T, uv);
      if (uIn > 0.5) { o = s * gone; }
      else { s.rgb *= 1.0 - dark; o = s * (1.0 - gone) * (1.0 - hot); }
      float flick = 0.8 + 0.4 * noise(vec2(p * 40.0, n * 12.0));
      vec3 fire = mix(u_tone, u_tone2, smoothstep(0.35, 1.0, hot)) * flick;
      float glow = exp(-abs(x) / max(w * 1.6, 1e-3)) * 0.35 * smoothstep(0.0, 0.05, p) * smoothstep(1.0, 0.95, p);
      o += (vec4(min(fire, 1.0), 1.0) * hot + light(u_tone * glow)) * extra();
    }`,
    },
  },
];
