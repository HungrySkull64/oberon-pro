'use strict';
// Transitions in which the pictures are cut up, or move about like cards.

// A picture with round corners, smaller or turned. card() is its shape and at() the
// place in the picture that shows at a spot v of the frame.
const CARD = `
vec2 cardAt(vec2 v, vec2 move, float scale, float deg) { return unhigh(turn(v - move, -deg) / scale); }
float card(vec2 q, float scale, float round) {
  vec2 b = aspect() * 0.5, d = abs(high(q)) - b + round;
  float far = (length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - round) * scale * uRes.y;
  return clamp(0.5 - far, 0.0, 1.0);
}
float around(vec2 q, float scale) { // how far outside it, in frame heights
  return length(max(abs(high(q)) - aspect() * 0.5, 0.0)) * scale;
}
`;

const LOOSE_TRANSITIONS = [
  {
    type: 'doors',
    name: 'Sliding Doors',
    about: 'The picture splits down the middle and slides apart',
    params: [
      pick('way', 'Doors', 'open', [
        ['open', 'Open onto the next clip'],
        ['close', 'Close with the next clip on them'],
      ]),
      degrees('angle', 'Angle', 0, [-90, 90]),
      percent('teeth', 'Zigzag cut', 0),
      { ...whole('count', 'Teeth', 6, [1, 24]), shown: (now) => now.teeth > 0 },
      percent('shadow', 'Shadow', 50),
      num('grow', 'Clip behind zooms', 15, [0, 60], '%'),
      bounceParam(),
      blurParam(20),
    ],
    pass: inMotion(`${ARRIVE}vec4 shot(float t) {
      float e = arrive(t);
      bool closing = u_way == 1.0;
      if (closing) e = 1.0 - e;
      vec2 v = high(uv), d = turn(vec2(1.0, 0.0), u_angle);
      float teeth = (abs(fract(dot(v, vec2(-d.y, d.x)) * u_count) * 2.0 - 1.0) - 0.5) * u_teeth / 100.0 * 0.5;
      float x = dot(v, d) - teeth, shift = e * (extent(d) * 0.5 + u_teeth / 100.0 * 0.26), away = abs(x) - shift;
      float door = e <= 0.0 ? 1.0 : clamp(away * uRes.y + 0.5, 0.0, 1.0);
      if ((uIn > 0.5) == closing) return texture(T, unhigh(v - d * sign(x) * shift)) * door;
      vec4 s = framed((uv - 0.5) / (1.0 + u_grow / 100.0 * (1.0 - e)) + 0.5);
      s.rgb *= 1.0 - u_shadow / 100.0 * 0.8 * exp(-max(-away, 0.0) * 12.0) * (1.0 - e);
      return s * (1.0 - door);
    }`),
  },
  {
    type: 'strips',
    name: 'Strips',
    about: 'Strips of the picture rush past each other',
    dirs: true,
    params: [
      whole('count', 'Strips', 6, [2, 40]),
      pick('way', 'Strips go', 'turns', [
        ['turns', 'By turns'],
        ['same', 'All the same way'],
      ]),
      percent('stagger', 'One after another', 40),
      percent('uneven', 'Uneven widths', 0),
      bounceParam(),
      blurParam(30),
    ],
    pass: inMotion(`${ARRIVE}vec4 shot(float t) {
      float s = dot(uv - 0.5, abs(vec2(uDir.y, uDir.x))) + 0.5;
      s += sin(s * 2.0 * PI * 1.5) * 0.09 * u_uneven / 100.0 * sin(s * PI);
      float i = floor(clamp(s, 0.0, 0.9999) * u_count), g = u_stagger / 100.0 * 0.7;
      float e = arrive(clamp((t - g * i / (u_count - 1.0)) / (1.0 - g), 0.0, 1.0));
      vec2 d = uDir * (u_way == 0.0 && mod(i, 2.0) == 1.0 ? -1.0 : 1.0);
      return inside(T, uIn > 0.5 ? uv + d * (1.0 - e) : uv - d * e);
    }`),
  },
  {
    type: 'pop',
    name: 'Pop In',
    about: 'The next clip pops up from nothing and fills the frame',
    params: [
      bounceParam(45),
      num('from', 'Starts at', 0, [0, 95], '%'),
      percent('round', 'Round corners', 25),
      degrees('tilt', 'Turns', 0, [-180, 180]),
      percent('shadow', 'Shadow', 50),
      percent('dim', 'Clip below darkens', 0),
      ...centerParams(),
      blurParam(),
    ],
    pass: inMotion(`${CARD}vec4 shot(float t) {
      bool leaving = uAlone > 0.5 && uIn < 0.5;
      float x = leaving ? 1.0 - t : t, from = u_from / 100.0;
      float e = mix(ease(x), 1.0 - cos(x * PI * 2.5) * pow(1.0 - x, 2.0), u_bounce / 100.0);
      float z = max(mix(from, 1.0, e), 1e-4), there = smoothstep(0.0, from > 0.0 ? 0.12 : 0.02, x);
      vec2 move = (vec2(u_cx, u_cy) / 100.0 - 0.5) * aspect() * (1.0 - z), v = high(uv);
      vec2 q = cardAt(v, move, z, u_tilt * (1.0 - e));
      float c = card(q, z, u_round / 200.0 * clamp(1.0 - e, 0.0, 1.0) * 2.0) * there;
      if (uIn > 0.5 || leaving) return texture(T, q) * c;
      vec4 s = texture(T, uv);
      s.rgb *= (1.0 - u_dim / 100.0 * clamp(e, 0.0, 1.0))
        * (1.0 - u_shadow / 100.0 * 0.7 * exp(-around(q, z) * 14.0) * there * min(1.0, 4.0 * z));
      return s * (1.0 - c);
    }`),
  },
  {
    type: 'fall',
    name: 'Fall Away',
    about: 'The picture comes loose, swings and drops off the screen',
    params: [
      num('swing', 'Swings', 14, [0, 60], '°'),
      degrees('tilt', 'Turns as it falls', 30, [-180, 180]),
      num('drift', 'Drifts sideways', 10, [-100, 100], '%'),
      percent('shadow', 'Shadow', 50),
      num('grow', 'Clip behind zooms', 10, [0, 60], '%'),
      blurParam(40),
    ],
    pass: inMotion(`${CARD}vec4 shot(float t) {
      float drop = max(0.0, t - 0.4) / 0.6, down = drop * drop, hang = min(t / 0.4, 1.0);
      float deg = u_swing * (1.0 - cos(hang * PI * 1.5) * (1.0 - hang * 0.4) - hang * 0.0) * step(0.0001, t) * 0.8;
      deg = mix(deg * smoothstep(0.0, 0.2, hang), u_tilt + deg, down);
      vec2 pin = aspect() * vec2(-0.5, -0.5), v = high(uv) - vec2(u_drift / 100.0, 2.4) * down;
      vec2 q = unhigh(turn(v - pin, -deg) + pin);
      float c = card(q, 1.0, 0.0);
      if (uIn < 0.5) return texture(T, q) * c;
      vec4 s = framed((uv - 0.5) / (1.0 + u_grow / 100.0 * (1.0 - smoothstep(0.2, 1.0, t))) + 0.5);
      s.rgb *= 1.0 - u_shadow / 100.0 * 0.7 * exp(-around(q, 1.0) * 9.0) * (1.0 - down);
      return s * (1.0 - c);
    }`),
  },
  {
    type: 'cards',
    name: 'Card Swap',
    about: 'Both pictures step back, trade places like cards, and fill the frame again',
    dirs: true,
    params: [
      num('size', 'Card size', 62, [25, 90], '%'),
      percent('round', 'Round corners', 15),
      degrees('tilt', 'Tilt', 6, [-45, 45]),
      percent('shadow', 'Shadow', 50),
      color('tone', 'Behind the cards', '#0b0b12'),
      blurParam(20),
    ],
    pass: inMotion(`${CARD}vec4 shot(float t) {
      float k = smoothstep(0.0, 0.35, t) * smoothstep(1.0, 0.65, t), z = mix(1.0, u_size / 100.0, k);
      float round = u_round / 200.0 * k, out1 = sin(PI * smoothstep(0.1, 0.9, t));
      vec2 far = uDir * (extent(uDir) * z * 0.56) * out1, v = high(uv);
      vec2 a = cardAt(v, far, z * 1.0, u_tilt * out1), b = cardAt(v, -far, z, -u_tilt * out1);
      float ca = card(a, z, round), cb = card(b, z, round), over = step(t, 0.5); // the leaving one on top at first
      float sa = 1.0 - u_shadow / 100.0 * 0.7 * exp(-around(b, z) * 12.0) * (1.0 - over) * k;
      float sb = 1.0 - u_shadow / 100.0 * 0.7 * exp(-around(a, z) * 12.0) * over * k;
      vec4 s = uIn > 0.5 ? texture(T, b) * cb * (1.0 - ca * over) : texture(T, a) * ca * (1.0 - cb * (1.0 - over));
      s.rgb *= uIn > 0.5 ? sb : sa;
      if (uAlone > 0.5) s = uIn > 0.5 ? texture(T, b) * cb * smoothstep(0.0, 0.3, t) : texture(T, a) * ca * smoothstep(1.0, 0.7, t);
      if (uAlone < 0.5 && uIn > 0.5) s += vec4(u_tone, 1.0) * (1.0 - ca) * (1.0 - cb);
      return s;
    }`),
  },
];
