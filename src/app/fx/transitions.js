'use strict';
// Transition styles: what they are called and how they look.

// Transitions run over a whole layer, already in its place in the frame.
//   p        0..1 through the transition (0 = start)
//   uIn      1 for the clip arriving (on top), 0 for the clip leaving
//   uAlone   1 when there is no neighbour: a fade in or out on its own
// The two clips are added together (see layers.js), so wherever one shows by an
// amount, the other must show by the rest of it.
//   uDir     which way things move, e.g. (-1, 0) = to the left
const TRANSITION_HEAD = `
uniform float p, uIn, uAlone;
uniform vec2 uDir;
float ease(float x) { return x < 0.5 ? 4.0 * x * x * x : 1.0 - pow(-2.0 * x + 2.0, 3.0) / 2.0; }
float seen(float from, float to) { float s = smoothstep(from, to, p); return uIn > 0.5 ? s : 1.0 - s; }
  // a dissolve between two moments
float across() { return dot(uv - 0.5, -uDir) + 0.5; } // 0 where the move ends up, 1 where it starts
`;
const throughColor = (c) => ({
  body: `void main() {
  float cut = uIn > 0.5 ? step(0.5, p) : 1.0 - step(0.5, p), k = 1.0 - abs(2.0 * p - 1.0);
  if (uAlone > 0.5) { cut = 1.0; k = uIn > 0.5 ? 1.0 - p : p; }
  vec4 s = texture(T, uv);
  o = mix(s, vec4(vec3(${c}), 1.0), smoothstep(0.0, 1.0, k)) * cut;
}`,
});

// dirs: it can go in four directions. own: one of our own.
const TRANSITIONS = [
  { type: 'dissolve', name: 'Dissolve', about: 'Fades in, fades out, or melts one clip into the next' },
  {
    type: 'black',
    name: 'Through Black',
    about: 'Dips to black in between',
    pass: throughColor('0.0'),
  },
  {
    type: 'white',
    name: 'Through White',
    about: 'Flashes to white in between',
    pass: throughColor('1.0'),
  },
  {
    type: 'wipe',
    name: 'Wipe',
    about: 'A soft edge uncovers the next clip',
    dirs: true,
    pass: {
      body: `void main() {
      float w = 0.06, m = smoothstep(0.0, w, across() - (1.0 - ease(p)) * (1.0 + w) + w);
      o = texture(T, uv) * (uIn > 0.5 ? m : 1.0 - m);
    }`,
    },
  },
  {
    type: 'slide',
    name: 'Slide Over',
    about: 'The next clip slides in on top',
    dirs: true,
    pass: {
      body: `void main() {
      float e = ease(p);
      if (uIn > 0.5) { o = inside(T, uv + uDir * (1.0 - e)); return; }
      if (uAlone > 0.5) { o = inside(T, uv - uDir * e); return; }
      vec2 q = uv + uDir * (1.0 - e), k = step(vec2(0.0), q) * step(q, vec2(1.0)); // covered by the one sliding in
      o = texture(T, uv) * (1.0 - k.x * k.y);
    }`,
    },
  },
  {
    type: 'push',
    name: 'Push',
    about: 'The next clip pushes this one out',
    dirs: true,
    pass: { body: `void main() { float e = ease(p); o = inside(T, uv + uDir * (uIn > 0.5 ? 1.0 - e : -e)); }` },
  },
  {
    type: 'whip',
    name: 'Whip',
    about: 'A fast blurred camera swing',
    dirs: true,
    pass: {
      mip: true,
      body: `void main() {
      float e = ease(p), off = uIn > 0.5 ? 1.0 - e : -e, len = sin(PI * p) * 0.45;
      vec4 c = vec4(0.0);
      for (int i = 0; i < 32; i++) {
        vec2 q = uv + uDir * (off + len * ((float(i) + 0.5) / 32.0 - 0.5)), k = step(vec2(0.0), q) * step(q, vec2(1.0));
        c += textureLod(T, q, max(0.0, log2(len * uRes.x / 32.0))) * k.x * k.y;
      }
      o = c / 32.0;
    }`,
    },
  },
  {
    type: 'zoom',
    name: 'Zoom Through',
    about: 'Rushes forward into the next clip',
    pass: {
      mip: true,
      body: `void main() {
      float e = ease(p), z = uIn > 0.5 ? mix(0.45, 1.0, e) : mix(1.0, 2.6, e), len = sin(PI * p) * 0.3;
      vec4 c = vec4(0.0);
      for (int i = 0; i < 24; i++) {
        float x = 1.0 + len * ((float(i) + 0.5) / 24.0 - 0.5);
        c += textureLod(T, mirrored(0.5 + (uv - 0.5) / z * x), max(0.0, log2(len * uRes.x / 48.0)));
      }
      o = c / 24.0 * seen(0.3, 0.7);
    }`,
    },
  },
  {
    type: 'defocus',
    name: 'Defocus',
    about: 'Blurs out of one clip and into the next',
    pass: {
      mip: true,
      body: `void main() {
      float r = (uAlone > 0.5 ? (uIn > 0.5 ? 1.0 - p : p) : sin(PI * p)) * 70.0 * uPx, w = 0.0;
      vec4 c = vec4(0.0);
      for (int i = 0; i < 72; i++) { // points on a disc, like a lens out of focus
        float a = float(i) * 2.399963, q = sqrt((float(i) + 0.5) / 72.0);
        vec4 s = textureLod(T, mirrored(uv + vec2(cos(a), sin(a)) * q * r / uRes), max(0.0, log2(r / 8.0)));
        float k = 1.0 + 3.0 * pow(lum(s.rgb), 4.0); c += s * k; w += k;
      }
      o = c / w * (uAlone > 0.5 ? seen(0.0, 1.0) : seen(0.3, 0.7));
    }`,
    },
  },
  {
    type: 'break',
    name: 'Wave Break',
    about: 'A wave rolls across and leaves the next clip behind it',
    dirs: true,
    own: true,
    pass: {
      body: `void main() {
      float aspect = abs(uDir.x) > 0.5 ? uRes.x / uRes.y : uRes.y / uRes.x; // everything below is in frame heights
      float side = dot(uv, vec2(-uDir.y, uDir.x));
      float roll = 0.07 * sin(side * 5.0 + p * 5.0) + 0.03 * sin(side * 11.0 - p * 9.0 + 1.0);
      float x = across() * aspect + roll - mix(aspect + 0.12, -0.55, ease(p));
      // 0 at the wave's front, growing behind it
      float body = 0.42, back = x / body; // the wave: 0 front, 1 where the water has drained off
      vec2 grain = vec2(side * 9.0, across() * aspect * 9.0);
      float lace = noise(grain * 2.0 + vec2(0.0, p * 6.0)) * 0.6 + noise(grain * 5.0 - vec2(0.0, p * 9.0)) * 0.4;
      float ragged = (lace - 0.5) * 0.05;
      float wet = smoothstep(0.0, 0.006, x + ragged * 0.5);        // inside the wave or behind it
      float clear = smoothstep(0.55, 1.0, back + (lace - 0.5) * 0.5); // the water has gone
      vec2 bend = uDir * (1.0 - clear) * 0.05 * sin(back * 5.0 + roll * 20.0);
      vec4 s = texture(T, mirrored(uv + bend));
      vec3 water = mix(vec3(0.62, 0.98, 0.92),
        mix(vec3(0.16, 0.72, 0.70), vec3(0.36, 0.30, 0.86), smoothstep(0.15, 0.8, back)), smoothstep(0.0, 0.22, back));
      water += 0.10 * sin(back * 26.0 + lace * 7.0 + roll * 30.0) * (1.0 - back);
      float foam = smoothstep(0.10, 0.0, x + ragged) + smoothstep(0.62, 0.78, lace) * smoothstep(0.9, 0.1, back) * 0.8
        + smoothstep(0.12, 0.0, abs(back - 0.75 - (lace - 0.5) * 0.4)) * 0.5;
      water = mix(water, vec3(1.0), clamp(foam, 0.0, 1.0));
      float cover = wet * (1.0 - clear) * (uIn < 0.5 && uAlone < 0.5 ? 0.0 : 1.0);
      vec4 below = uIn > 0.5 ? s * wet : texture(T, uv) * (1.0 - wet);
      o = mix(below, vec4(clamp(water, 0.0, 1.0), 1.0), cover * mix(0.93, 0.7, clamp(back, 0.0, 1.0)));
    }`,
    },
  },
  {
    type: 'signal',
    name: 'Signal Break',
    about: 'Torn blocks flip over to the next clip',
    own: true,
    pass: {
      body: `void main() {
      float f = floor(p * 14.0), k = sin(PI * p);
      vec2 cell = floor(uv * vec2(12.0, 9.0)); float row = floor(uv.y * 24.0);
      float flip = step(hash(cell) * 0.8 + 0.1, p + (hash(cell + f) - 0.5) * 0.25 * k);
      if (p >= 1.0) flip = 1.0;
      if (p <= 0.0) flip = 0.0;
      vec2 q = uv + vec2(step(0.7, hash(vec2(row, f))) * (hash(vec2(row, f + 3.0)) - 0.5) * 0.3 * k, 0.0);
      float d = 0.02 * k;
      vec4 r = texture(T, mirrored(q + vec2(d, 0))), g = texture(T, mirrored(q)),
        b = texture(T, mirrored(q - vec2(d, 0)));
      float m = uIn > 0.5 ? flip : 1.0 - flip;
      o = vec4(min(vec3(r.r, g.g, b.b), vec3(1.0)), max(g.a, max(r.a, b.a))) * m;
    }`,
    },
  },
];
const TRANSITION_BY_TYPE = new Map(TRANSITIONS.map((t) => [t.type, t]));
const DIRECTIONS = [
  ['left', 'Left'],
  ['right', 'Right'],
  ['up', 'Up'],
  ['down', 'Down'],
];
