'use strict';
// What the transition shaders share. A transition runs over a whole layer, already in
// its place in the frame, once for each clip. Besides what every shader has (glsl.js):
//   p        0..1 through the transition (0 = start)
//   uIn      1 for the clip arriving (on top), 0 for the clip leaving
//   uAlone   1 when there is no neighbour: a fade in or out on its own
//   uDir     which way things move, e.g. (-1, 0) = to the left
//   u_<key>  each of its controls
// The two clips are added together (see layers.js), so wherever one shows by an
// amount, the other must show by the rest of it: share() does that. What belongs to
// neither clip (a line, a light) is drawn once, by the one for which extra() is 1.
const TRANSITION_HEAD = `
uniform float p, uIn, uAlone;
uniform vec2 uDir;
float ease(float x) { return x < 0.5 ? 4.0 * x * x * x : 1.0 - pow(-2.0 * x + 2.0, 3.0) / 2.0; }
float gently(float x) { return x * x * (3.0 - 2.0 * x); }
float bounced(float x) { return 1.0 - abs(cos(x * PI * 2.5)) * pow(1.0 - x, 1.6); } // hits the end, and settles
float share(float m) { return uIn > 0.5 ? m : 1.0 - m; }
float seen(float from, float to) { return share(smoothstep(from, to, p)); } // a dissolve between two moments
float extra() { return max(uIn, uAlone); }
float mid() { return sin(PI * p); } // 0 at both ends, 1 halfway
float swell() { return 0.5 - 0.5 * cos(2.0 * PI * p); } // the same, slow to start and to end
float across() { return dot(uv - 0.5, -uDir) + 0.5; } // 0 where the move ends up, 1 where it starts
vec2 aspect() { return vec2(uRes.x / uRes.y, 1.0); }
vec2 high(vec2 q) { return (q - 0.5) * aspect(); } // from the middle, in frame heights
vec2 unhigh(vec2 v) { return v / aspect() + 0.5; }
float within(vec2 q) { // 1 inside the frame, with a smooth edge
  vec2 k = clamp(min(q, 1.0 - q) * uRes + 0.5, 0.0, 1.0);
  return k.x * k.y;
}
vec4 framed(vec2 q) { return texture(T, q) * within(q); }
vec4 light(vec3 c) { return vec4(c, max(c.r, max(c.g, c.b))); } // adds to what is there
float extent(vec2 d) { return dot(abs(d), aspect()); } // how long the frame is that way
float along(vec2 d) { return dot(high(uv), d) / extent(d) + 0.5; } // 0 to 1 over the frame, that way
float cloud(vec2 q) {
  return noise(q) * 0.5 + noise(q * 2.1 + 7.3) * 0.27 + noise(q * 4.3 + 3.1) * 0.15 + noise(q * 8.7 + 1.7) * 0.08;
}
`;

const percent = (key, label, v, more) => num(key, label, v, [0, 100], '%', more);
const degrees = (key, label, v, range = [-180, 180]) => num(key, label, v, range, '°');
const whole = (key, label, v, range) => num(key, label, v, range, '', { step: 1, places: 0 });
const IN_CENTER = { fold: 'Center' };
const centerParams = () => [percent('cx', 'Center across', 50, IN_CENTER), percent('cy', 'Center down', 50, IN_CENTER)];
const blurParam = (v = 0) => percent('blur', 'Motion blur', v);

// ---------- Uncovering the next clip ----------

// `field` is GLSL with `float field()`: when each spot turns, from 0 (first) to 1 (last).
// The edge between the clips can be soft, ragged, and have a line on it. `pace` is how
// it gets going and comes to rest.
const uncovering = (field, pace = 'gently') => ({
  body: `${field}
void main() {
  float f = clamp(field(), 0.0, 1.0);
  if (u_flip > 0.5) f = 1.0 - f;
  if (u_rough > 0.0) f = mix(f, clamp(cloud(high(uv) * 9.0) * 1.5 - 0.25, 0.0, 1.0), u_rough / 100.0 * 0.6);
  float soft = max(u_soft / 100.0, 0.002), line = u_line / 100.0;
  float x = ${pace}(p) * (1.0 + soft + line) - f;
  float front = smoothstep(0.0, soft, x), m = line > 0.0 ? smoothstep(0.0, soft, x - line) : front;
  vec4 s = texture(T, uv) * (uIn > 0.5 ? m : 1.0 - front);
  o = s + vec4(u_tone, 1.0) * (front - m) * extra();
}`,
});
const IN_EDGE = { fold: 'Edge' };
const edgeParams = (soft, { line = 0, tone = '#ffffff', rough = 0 } = {}) => [
  percent('soft', 'Soft edge', soft),
  percent('rough', 'Ragged edge', rough, IN_EDGE),
  num('line', 'Line on the edge', line, [0, 30], '%', IN_EDGE),
  { ...color('tone', 'Line color', tone), ...IN_EDGE, shown: (now) => now.line > 0 },
  {
    ...pick('flip', 'Order', 'forward', [
      ['forward', 'Forward'],
      ['back', 'The other way round'],
    ]),
    ...IN_EDGE,
  },
];

// ---------- Moving pictures ----------

// `shot` is GLSL with `vec4 shot(float t)`: this clip's picture when the move is at t.
// Its motion blur is a real one: the picture while the shutter is open.
const inMotion = (shot, most = 0.16) => ({
  body: `${shot}
void main() {
  float open = u_blur / 100.0 * ${most.toFixed(2)} * min(1.0, min(p, 1.0 - p) * 8.0);
  if (open <= 0.0) { o = shot(p); return; }
  float jitter = hash(uv * uRes + 0.5);
  vec4 c = vec4(0.0);
  for (int i = 0; i < 24; i++) c += shot(clamp(p + open * ((float(i) + jitter) / 24.0 - 0.5), 0.0, 1.0));
  o = c / 24.0;
}`,
});

// ---------- Bending pictures ----------

// How gradually one bent picture turns into the other, around the middle.
const overlapParam = (v = 40) => percent('overlap', 'Overlap', v);
const OVERLAP = 'float overlap() { float w = max(u_overlap / 200.0, 0.001); return seen(0.5 - w, 0.5 + w); }\n';

// The average over a disc of radius r (output pixels) around q, reading smaller copies
// of the picture so that few points are enough. Bright spots count more by `shine`.
const DISC = `vec4 disc(vec2 q, float r, float shine, vec2 shape) {
  vec4 c = vec4(0.0); float w = 0.0;
  for (int i = 0; i < 72; i++) { // like a lens out of focus
    float a = float(i) * 2.399963, d = sqrt((float(i) + 0.5) / 72.0);
    vec4 s = textureLod(T, mirrored(q + vec2(cos(a), sin(a)) * shape * d * r / uRes), max(0.0, log2(r / 8.0)));
    float k = 1.0 + shine * pow(lum(s.rgb), 4.0); c += s * k; w += k;
  }
  return c / w;
}
`;
