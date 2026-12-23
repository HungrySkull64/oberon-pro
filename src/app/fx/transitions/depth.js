'use strict';
// Transitions in which the pictures turn in space.

// A flat picture standing in space, seen from in front of the middle of the frame.
// The way things move counts as "across" (from where the next clip comes), so one
// shader does all four directions. All in frame heights.
//   onPlane(v, at, deep, deg)   where a spot v of the frame lies on a picture whose
//                               middle is `at` across and `deep` away, turned by deg:
//                               across and up on it, and 1 if its front is seen, -1 its
//                               back, 0 if it isn't there at all
const SPACE = `
vec2 turnedWay(vec2 v) { return vec2(dot(v, -uDir), dot(v, vec2(-uDir.y, uDir.x))); }
vec2 wayBack(vec2 w) { return unhigh(-uDir * w.x + vec2(-uDir.y, uDir.x) * w.y); }
vec2 halves() { return vec2(extent(uDir), extent(uDir.yx)) * 0.5; }
float eye() { return mix(6.0, 0.9, u_near / 100.0); }
vec3 onPlane(vec2 v, float at, float deep, float deg) {
  float a = radians(deg), c = cos(a), s = sin(a), d = eye(), det = c * d - v.x * s;
  if (abs(det) < 1e-4) return vec3(0.0);
  float k = (c * (deep + d) - s * at) / det, u = (v.x * (deep + d) - d * at) / det;
  return k > 0.0 ? vec3(u, v.y * k, sign(det)) : vec3(0.0);
}
float onIt(vec3 w, vec2 size) { // 1 on a picture of that size (halves), with a smooth edge
  vec2 k = clamp((size - abs(w.xy)) * uRes.y + 0.5, 0.0, 1.0);
  return k.x * k.y * abs(w.z);
}
`;
const nearParam = (v = 50) => percent('near', 'Depth', v);
const shadeParam = (v = 50) => percent('shade', 'Shading', v);
const behindParam = () => color('tone', 'Behind', '#0b0b12');

const DEPTH_TRANSITIONS = [
  {
    type: 'cube',
    name: 'Cube',
    about: 'The clips are two sides of a cube that turns',
    dirs: true,
    params: [
      nearParam(),
      num('back', 'Steps back', 30, [0, 200], '%'),
      shadeParam(),
      behindParam(),
      bounceParam(),
      blurParam(15),
    ],
    pass: inMotion(`${SPACE}${ARRIVE}vec4 shot(float t) {
      float deg = 90.0 * arrive(t), a = radians(deg), back = u_back / 100.0 * sin(PI * t);
      vec2 v = turnedWay(high(uv)), h = halves();
      vec3 one = onPlane(v, -h.x * sin(a), h.x * (1.0 - cos(a)) + back, -deg);
      vec3 two = onPlane(v, h.x * cos(a), h.x * (1.0 - sin(a)) + back, 90.0 - deg);
      float m1 = one.z > 0.0 ? onIt(one, h) : 0.0, m2 = two.z > 0.0 ? onIt(two, h) : 0.0;
      if (m1 + m2 > 1.0) m1 = 1.0 - m2;
      vec4 s = uIn > 0.5 ? texture(T, wayBack(two.xy)) * m2 : texture(T, wayBack(one.xy)) * m1;
      s.rgb *= 1.0 - u_shade / 100.0 * (uIn > 0.5 ? cos(a) : sin(a));
      return s + vec4(u_tone, 1.0) * (1.0 - m1 - m2) * extra();
    }`),
  },
  {
    type: 'flip',
    name: 'Flip Over',
    about: 'The picture turns over, in one piece or in many panels',
    dirs: true,
    params: [
      whole('columns', 'Panels across', 1, [1, 16]),
      whole('rows', 'Panels down', 1, [1, 16]),
      percent('stagger', 'One after another', 50),
      nearParam(),
      num('turns', 'Half turns', 1, [1, 7], '', { step: 2, places: 0 }),
      shadeParam(),
      behindParam(),
      blurParam(15),
    ],
    pass: inMotion(`${SPACE}vec4 shot(float t) {
      vec2 n = vec2(u_columns, u_rows), c = min(floor(uv * n), n - 1.0), mid0 = (c + 0.5) / n;
      vec2 h = abs(turnedWay(aspect() / n)) * 0.5, v = turnedWay(high(uv) - high(mid0));
      float g = n.x * n.y > 1.5 ? u_stagger / 100.0 * 0.75 : 0.0;
      float e = ease(clamp((t - g * (1.0 - dot(mid0 - 0.5, -uDir) - 0.5)) / (1.0 - g), 0.0, 1.0));
      float odd = floor(u_turns * 0.5) * 2.0 + 1.0, deg = 180.0 * odd * e, a = radians(deg);
      vec3 w = onPlane(v, 0.0, h.x * abs(sin(a)), deg);
      float on = max(onIt(w, h), 1.0 - smoothstep(0.0, 0.02, abs(sin(a)))), next = step(w.z, 0.0);
      if (w.z < 0.0) w.x = -w.x; // seen from behind
      vec4 s = texture(T, wayBack(w.xy + turnedWay(high(mid0)))) * on * share(next);
      s.rgb *= 1.0 - u_shade / 100.0 * abs(sin(a)) * 0.8;
      return s + vec4(u_tone, 1.0) * (1.0 - on) * extra();
    }`),
  },
  {
    type: 'swing',
    name: 'Swing Open',
    about: 'The picture opens like a door onto the next clip',
    dirs: true,
    params: [
      pick('leaves', 'Doors', 'two', [
        ['one', 'One'],
        ['two', 'Two'],
      ]),
      nearParam(60),
      shadeParam(60),
      num('grow', 'Clip behind zooms', 25, [0, 60], '%'),
      percent('dim', 'Clip behind lights up', 60),
      bounceParam(),
      blurParam(15),
    ],
    pass: inMotion(`${SPACE}${ARRIVE}vec4 shot(float t) {
      vec2 v = turnedWay(high(uv)), h = halves();
      bool two = u_leaves == 1.0;
      float e = arrive(t), wide = two ? h.x * 0.5 : h.x, side = two && v.x > 0.0 ? 1.0 : -1.0;
      float deg = e * (90.0 + degrees(atan(h.x / eye()))) , a = radians(deg);
      // The hinge is at the edge of the frame, and the door turns away from you.
      vec3 w = onPlane(v, side * (h.x - wide * cos(a)), wide * sin(a), -side * deg);
      float door = w.z > 0.0 ? onIt(w, vec2(wide, h.y)) : 0.0;
      if (e <= 0.0) door = 1.0;
      if (e >= 1.0) door = 0.0;
      if (uIn < 0.5) {
        vec4 s = texture(T, wayBack(w.xy + vec2(side * (h.x - wide), 0.0))) * door;
        s.rgb *= 1.0 - u_shade / 100.0 * sin(min(a, PI * 0.5));
        return s;
      }
      vec4 s = framed((uv - 0.5) / (1.0 + u_grow / 100.0 * (1.0 - min(e, 1.0))) + 0.5);
      s.rgb *= 1.0 - u_dim / 100.0 * (1.0 - min(e, 1.0));
      return s * (1.0 - door);
    }`),
  },
  {
    type: 'page',
    name: 'Page Turn',
    about: 'The picture curls up and turns like the page of a book',
    dirs: true,
    params: [
      degrees('tilt', 'Tilt', 20, [-70, 70]),
      num('curl', 'Size of the curl', 14, [2, 60], '%'),
      color('tone', 'Back of the page', '#e8e8f2'),
      percent('see', 'Shows through', 20),
      percent('shadow', 'Shadow', 60),
      blurParam(),
    ],
    pass: inMotion(`vec4 shot(float t) {
      vec2 d = -turn(uDir, u_tilt), v = high(uv); // d: the side that lifts first
      float r = u_curl / 100.0, far = extent(d) * 0.5, s = dot(v, d), e = t * t * (3.0 - 2.0 * t);
      float c = mix(far, -far - r * 1.01, e), x = s - c; // the page is flat up to c, then rolls up around a tube
      float on = x > r ? 0.0 : 1.0, back = 0.0, at = s, lit = 1.0;
      if (x > 0.0 && x <= r) {
        float a = asin(clamp(x / r, 0.0, 1.0));
        at = c + r * (PI - a);
        vec2 q = unhigh(v + d * (at - s));
        if (within(q) > 0.0) { back = 1.0; lit = 0.55 + 0.45 * cos(a * 0.9); }
        else { at = c + r * a; on = within(unhigh(v + d * (at - s))); lit = 1.0 - 0.45 * x / r; }
      } else if (x <= 0.0) {
        float top = c + PI * r - x;
        if (within(unhigh(v + d * (top - s))) > 0.0) { at = top; back = 1.0; }
        else lit = 1.0 - 0.35 * u_shadow / 100.0 * exp(x * 7.0) * step(c - x + PI * r, far * 1.35) * min(1.0, t * 8.0);
      }
      if (t <= 0.0) { on = 1.0; at = s; back = 0.0; lit = 1.0; }
      if (uIn > 0.5) {
        vec4 below = texture(T, uv);
        below.rgb *= 1.0 - u_shadow / 100.0 * 0.75 * exp(-max(x - r * 0.6, 0.0) * 9.0) * min(1.0, (1.0 - t) * 8.0);
        return below * (1.0 - on);
      }
      vec4 page = texture(T, unhigh(v + d * (at - s)));
      if (back > 0.5) page.rgb = mix(u_tone * page.a, page.rgb, u_see / 100.0);
      page.rgb *= lit;
      return page * on;
    }`),
  },
  {
    type: 'tunnel',
    name: 'Fly Past',
    about: 'The picture flies up and past you, with the next clip coming from far away',
    params: [
      num('near', 'Speed', 60, [0, 100], '%'),
      degrees('tilt', 'Turns', 25, [-180, 180]),
      percent('round', 'Round corners', 10),
      percent('fade', 'Fades as it passes', 50),
      ...centerParams(),
      behindParam(),
      blurParam(40),
    ],
    pass: inMotion(`${CARD}vec4 shot(float t) {
      vec2 at = (vec2(u_cx, u_cy) / 100.0 - 0.5) * aspect(), v = high(uv) - at;
      float e = t * t, z1 = 1.0 / max(1.0 - e * (1.0 + u_near / 100.0 * 0.6), 1e-3), n = 1.0 - ease(t);
      float z2 = 1.0 / (1.0 + n * mix(3.0, 25.0, u_near / 100.0)), gone = smoothstep(0.0, 0.05, 1.0 - t);
      vec2 a = unhigh(turn(v, -u_tilt * e) / z1 + at), b = unhigh(turn(v, u_tilt * n) / z2 + at);
      float ca = card(a, z1, u_round / 200.0 * smoothstep(0.0, 0.2, t));
      if (1.0 - e * (1.0 + u_near / 100.0 * 0.6) <= 0.0) ca = 0.0;
      ca *= gone * (1.0 - u_fade / 100.0 * smoothstep(1.2, 4.0, z1));
      float cb = card(b, z2, u_round / 200.0 * smoothstep(0.0, 0.2, n)) * smoothstep(0.0, 0.1, t);
      if (uIn < 0.5) return texture(T, a) * ca;
      return (texture(T, b) * cb + vec4(u_tone, 1.0) * (1.0 - cb) * (1.0 - uAlone)) * (1.0 - ca);
    }`),
  },
];
