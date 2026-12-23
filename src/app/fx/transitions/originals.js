'use strict';
// Transitions of our own.

const ORIGINAL_TRANSITIONS = [
  {
    type: 'break',
    name: 'Wave Break',
    about: 'A wave rolls across and leaves the next clip behind it',
    dirs: true,
    params: [
      color('foam', 'Foam', '#ffffff'),
      color('crest', 'Crest', '#9efaeb'),
      color('water', 'Water', '#29b8b3'),
      color('depths', 'Depths', '#5c4ddb'),
      num('wide', 'Width of the wave', 100, [30, 250], '%'),
      num('roll', 'Swell', 100, [0, 300], '%'),
      num('lace', 'Foam amount', 100, [0, 250], '%'),
      percent('see', 'Clearness of the water', 25),
    ],
    pass: {
      body: `void main() {
      float aspect = abs(uDir.x) > 0.5 ? uRes.x / uRes.y : uRes.y / uRes.x; // everything below is in frame heights
      float side = dot(uv, vec2(-uDir.y, uDir.x)), size = u_wide / 100.0, swell = u_roll / 100.0;
      float roll = (0.07 * sin(side * 5.0 + p * 5.0) + 0.03 * sin(side * 11.0 - p * 9.0 + 1.0)) * swell;
      float body = 0.42 * size, x = across() * aspect + roll - mix(aspect + 0.12 + 0.1 * max(swell - 1.0, 0.0), -0.55 - max(swell - 1.0, 0.0) * 0.1 - max(size - 1.0, 0.0) * 0.55, ease(p));
      // 0 at the wave's front, growing behind it
      float back = x / body; // the wave: 0 front, 1 where the water has drained off
      vec2 grain = vec2(side * 9.0, across() * aspect * 9.0);
      float lace = noise(grain * 2.0 + vec2(0.0, p * 6.0)) * 0.6 + noise(grain * 5.0 - vec2(0.0, p * 9.0)) * 0.4;
      float ragged = (lace - 0.5) * 0.05;
      float wet = smoothstep(0.0, 0.006, x + ragged * 0.5);        // inside the wave or behind it
      float clear = smoothstep(0.55, 1.0, back + (lace - 0.5) * 0.5); // the water has gone
      vec2 bend = uDir * (1.0 - clear) * 0.05 * sin(back * 5.0 + roll * 20.0);
      vec4 s = texture(T, mirrored(uv + bend));
      vec3 water = mix(u_crest, mix(u_water, u_depths, smoothstep(0.15, 0.8, back)), smoothstep(0.0, 0.22, back));
      water += 0.10 * sin(back * 26.0 + lace * 7.0 + roll * 30.0) * (1.0 - back);
      float foam = smoothstep(0.10, 0.0, x + ragged) + smoothstep(0.62, 0.78, lace) * smoothstep(0.9, 0.1, back) * 0.8
        + smoothstep(0.12, 0.0, abs(back - 0.75 - (lace - 0.5) * 0.4)) * 0.5;
      water = mix(water, u_foam, clamp(foam * u_lace / 100.0, 0.0, 1.0));
      float cover = step(p, 0.9999) * wet * (1.0 - clear) * (uIn < 0.5 && uAlone < 0.5 ? 0.0 : 1.0), see = u_see / 25.0;
      vec4 below = uIn > 0.5 ? s * wet : texture(T, uv) * (1.0 - wet);
      o = mix(below, vec4(clamp(water, 0.0, 1.0), 1.0),
        cover * max(0.0, mix(1.0 - 0.07 * see, 1.0 - 0.3 * see, clamp(back, 0.0, 1.0))));
    }`,
    },
  },
  {
    type: 'signal',
    name: 'Signal Break',
    about: 'Torn blocks flip over to the next clip',
    params: [
      whole('count', 'Blocks', 12, [2, 60]),
      num('tear', 'Torn lines', 100, [0, 300], '%'),
      num('split', 'Color split', 100, [0, 400], '%'),
      whole('beat', 'Jumps', 14, [2, 40]),
      percent('dirt', 'Broken colors', 0),
      whole('seed', 'Another pattern', 0, [0, 50]),
    ],
    pass: {
      body: `void main() {
      float f = floor(p * u_beat), k = sin(PI * p);
      vec2 cell = floor(uv * vec2(u_count, floor(u_count * 0.75))) + u_seed * 13.0; float row = floor(uv.y * u_count * 2.0);
      float flip = step(hash(cell) * 0.8 + 0.1, p + (hash(cell + f) - 0.5) * 0.25 * k);
      if (p >= 1.0) flip = 1.0;
      if (p <= 0.0) flip = 0.0;
      vec2 tear = vec2(row, f + u_seed);
      vec2 q = uv + vec2(step(0.7, hash(tear)) * (hash(tear + vec2(0.0, 3.0)) - 0.5) * 0.3 * k * u_tear / 100.0, 0.0);
      float d = 0.02 * k * u_split / 100.0;
      vec4 r = texture(T, mirrored(q + vec2(d, 0))), g = texture(T, mirrored(q)),
        b = texture(T, mirrored(q - vec2(d, 0)));
      vec3 c = min(vec3(r.r, g.g, b.b), vec3(1.0));
      float bad = step(1.0 - u_dirt / 100.0 * k, hash(cell + f * 3.0 + 9.0)), a = max(g.a, max(r.a, b.a));
      c = mix(c, a * (hash(cell + f) > 0.5 ? 1.0 - c.gbr : floor(c * 4.0) / 2.0), bad);
      o = vec4(min(c, vec3(1.0)), a) * share(flip);
    }`,
    },
  },
  {
    type: 'tape',
    name: 'Tape Skip',
    about: 'An old video tape loses its place and finds the next clip',
    params: [
      percent('noise', 'Snow', 60),
      num('bend', 'Bent lines', 100, [0, 300], '%'),
      num('rolls', 'Rolls by', 1, [0, 6], '', { step: 1, places: 0 }),
      percent('bleed', 'Color bleeds', 60),
      percent('lines', 'Scan lines', 40),
      overlapParam(6),
    ],
    pass: {
      body: `${OVERLAP}void main() {
      float k = smoothstep(0.0, 0.25, p) * smoothstep(1.0, 0.75, p), f = floor(p * 40.0), row = floor(uv.y * 270.0);
      float y = uv.y + ease(p) * u_rolls, line = floor(y); y -= line;
      float band = exp(-pow((fract(uv.y + p * 2.3) - 0.5) * 9.0, 2.0)) + exp(-pow((fract(uv.y - p * 1.3 + 0.4) - 0.5) * 22.0, 2.0));
      float x = uv.x + ((noise(vec2(uv.y * 6.0, f)) - 0.5) * 0.10 + (hash(vec2(row, f)) - 0.5) * 0.16 * band
        + pow(uv.y, 12.0) * 0.12 * sin(f)) * k * u_bend / 100.0;
      vec2 q = vec2(x, y); float d = 0.018 * k * u_bleed / 100.0;
      vec4 s = texture(T, mirrored(q)), a = texture(T, mirrored(q + vec2(d, 0.0))), b = texture(T, mirrored(q - vec2(d * 1.6, 0.0)));
      vec3 c = s.rgb; float l = lum(c);
      vec3 soft = vec3(a.r - lum(a.rgb), (a.g - lum(a.rgb) + b.g - lum(b.rgb)) * 0.5, b.b - lum(b.rgb));
      c = mix(c, vec3(l) + soft * 1.25, min(1.0, k * u_bleed / 30.0));
      float snow = step(1.0 - 0.55 * u_noise / 100.0, hash(floor(uv * vec2(480.0, 270.0)) + f * 7.0)) * (band * 0.9 + 0.12);
      c = mix(c, vec3(hash(vec2(row, f + 3.0)) * 0.5 + 0.5) * s.a, snow * k);
      c *= 1.0 - k * u_lines / 100.0 * 0.45 * (0.5 + 0.5 * cos(uv.y * 270.0 * 2.0 * PI));
      float seam = smoothstep(0.03, 0.0, min(y, 1.0 - y)) * k * min(1.0, u_rolls);
      o = vec4(clamp(c * (1.0 - seam), 0.0, 1.0), s.a) * overlap();
    }`,
    },
  },
  {
    type: 'melt',
    name: 'Meltdown',
    about: 'The picture melts and drips away',
    dirs: true,
    params: [
      whole('count', 'Drips', 24, [3, 120]),
      percent('uneven', 'Uneven', 60),
      percent('stretch', 'Stretches', 50),
      pick('edge', 'Drips are', 'round', [
        ['round', 'Round'],
        ['square', 'Square'],
      ]),
      percent('shadow', 'Shadow', 40),
      whole('seed', 'Another pattern', 1, [1, 50]),
    ],
    pass: {
      body: `
      float drop(float i) { // how far this drip has come
        float slow = mix(hash(vec2(i, u_seed)), noise(vec2(i * 0.35, u_seed)), 0.5) * u_uneven / 100.0;
        float x = clamp(p * (1.0 + slow * 0.8) - slow * 0.8, 0.0, 1.0);
        return x * x * (1.6 + slow);
      }
      void main() {
      vec2 d = uDir; float x = 1.0 - across(); // 0 where the drips start, 1 where they go
      float s = dot(uv - 0.5, abs(d.yx)) + 0.5, n = s * u_count, i = floor(n), f = fract(n) - 0.5;
      float fall = drop(i), wide = abs(dot(d.yx, uRes)) / u_count / abs(dot(d, uRes));
      float top = fall;
      if (u_edge == 0.0) { // round ends: hollows between two drips
        float side = drop(i + sign(f)), t = abs(f) * 2.0;
        top = mix(fall, max(fall, side), smoothstep(0.75, 1.0, t) * 0.5) + (1.0 - sqrt(max(0.0, 1.0 - t * t))) * wide * 0.5 * min(1.0, fall * 20.0);
      }
      float len = abs(dot(d, uRes)), here = fall <= 0.0 ? 1.0 : clamp((x - top) * len + 0.5, 0.0, 1.0);
      if (p >= 1.0) here = 0.0;
      if (uIn > 0.5) {
        vec4 below = texture(T, uv);
        below.rgb *= 1.0 - u_shadow / 100.0 * 0.7 * exp(-max(top - x, 0.0) * 16.0) * min(1.0, (1.0 - p) * 5.0);
        o = below * (1.0 - here); return;
      }
      float moved = x - fall, held = (x - fall) / max(1.0 - fall, 0.02);
      float from = mix(moved, clamp(held, 0.0, 1.0), u_stretch / 100.0 * step(fall, 0.98));
      o = texture(T, uv + d * (clamp(from, 0.0, 1.0) - x)) * here;
    }`,
    },
  },
  {
    type: 'scan',
    name: 'Scanner',
    about: 'A beam of light scans the frame and builds the next clip out of lines',
    dirs: true,
    params: [
      color('tone', 'Beam', '#3ee6c8'),
      color('tone2', 'Lines', '#8b7cff'),
      num('wide', 'Width', 35, [5, 100], '%'),
      num('grid', 'Grid', 24, [0, 80], '', { step: 1, places: 0 }),
      percent('dark', 'Darkens', 70),
      num('shine', 'Glow', 100, [0, 300], '%'),
    ],
    pass: {
      body: `void main() {
      float w = u_wide / 100.0, x = mix(-0.02, 1.02 + w, gently(p)) - 1.0 + across(); // how far behind the beam
      float front = smoothstep(0.0, 0.002, x), done = smoothstep(w * 0.45, w, x), fresh = front * (1.0 - done);
      vec2 e = 1.5 * uPx / uRes; vec4 s = texture(T, uv);
      vec3 gx = texture(T, uv + vec2(e.x, 0.0)).rgb - texture(T, uv - vec2(e.x, 0.0)).rgb;
      vec3 gy = texture(T, uv + vec2(0.0, e.y)).rgb - texture(T, uv - vec2(0.0, e.y)).rgb;
      float edges = clamp(sqrt(dot(gx, gx) + dot(gy, gy)) * 2.2, 0.0, 1.0);
      float grid = 0.0;
      if (u_grid > 0.5) {
        vec2 g = abs(fract(high(uv) * u_grid) - 0.5) * uRes.y / u_grid;
        grid = clamp(1.6 * uPx - (0.5 * uRes.y / u_grid - max(g.x, g.y)), 0.0, 1.0) * 0.35;
      }
      vec3 c = s.rgb * (1.0 - fresh * u_dark / 100.0) + (u_tone2 * edges + u_tone * grid) * fresh * s.a;
      o = vec4(min(c, vec3(1.0)), s.a) * share(front);
      float beam = exp(-abs(x) * 220.0) + exp(-abs(x) * 24.0) * 0.45;
      beam *= smoothstep(0.0, 0.04, p) * smoothstep(1.0, 0.96, p);
      o += light(min((u_tone * beam + exp(-abs(x) * 300.0) * 0.6) * u_shine / 100.0, 1.0)) * extra() * min(1.0, u_shine);
    }`,
    },
  },
  {
    type: 'neon',
    name: 'Neon Lines',
    about: 'The picture goes dark but for glowing outlines, which turn into the next clip',
    params: [
      color('tone', 'First color', '#ff3c8e'),
      color('tone2', 'Second color', '#3ee6c8'),
      num('line', 'Line width', 3, [1, 14], 'px', { step: 0.5 }),
      num('shine', 'Glow', 100, [0, 300], '%'),
      percent('dark', 'Darkness', 100),
      overlapParam(35),
    ],
    pass: {
      mip: true,
      body: `${OVERLAP}
      float edgeAt(vec2 q, float r, float lod) {
        vec2 e = r / uRes;
        vec3 x = textureLod(T, mirrored(q + vec2(e.x, 0.0)), lod).rgb - textureLod(T, mirrored(q - vec2(e.x, 0.0)), lod).rgb;
        vec3 y = textureLod(T, mirrored(q + vec2(0.0, e.y)), lod).rgb - textureLod(T, mirrored(q - vec2(0.0, e.y)), lod).rgb;
        return sqrt(dot(x, x) + dot(y, y));
      }
      void main() {
      float k = smoothstep(0.0, 0.32, p) * smoothstep(1.0, 0.68, p), r = u_line * uPx * 0.6;
      float line = smoothstep(0.12, 0.5, edgeAt(uv, max(r, 1.0), max(0.0, log2(max(r, 1.0)))));
      float glow = 0.0;
      for (int i = 0; i < 16; i++) {
        float a = float(i) * 2.399963, d = (0.25 + float(i) / 16.0) * 26.0 * uPx;
        glow += smoothstep(0.1, 0.6, edgeAt(uv + vec2(cos(a), sin(a)) * d / uRes, r * 2.0 + 2.0, max(0.0, log2(5.0 * uPx)))) / 16.0;
      }
      vec3 tone = mix(u_tone, u_tone2, clamp(p + (uv.x - 0.5) * 0.6, 0.0, 1.0));
      vec4 s = texture(T, uv);
      vec3 lit = tone * (line * 0.9 + glow * 0.7 * u_shine / 100.0) + vec3(line * line * 0.12);
      o = vec4(clamp(s.rgb * (1.0 - k * u_dark / 100.0) + lit * k * s.a, 0.0, 1.0), s.a) * overlap();
    }`,
    },
  },
  {
    type: 'flicker',
    name: 'Flicker Cut',
    about: 'Jumps back and forth between the clips, faster and faster, until the next one stays',
    params: [
      whole('count', 'Jumps', 6, [2, 24]),
      num('zoom', 'Jumps closer', 15, [0, 100], '%'),
      percent('turned', 'Turned colors', 0),
      percent('flash', 'Flashes', 20),
      color('tone', 'Flash color', '#ffffff'),
      whole('seed', 'Another pattern', 1, [1, 50]),
    ],
    pass: {
      body: `void main() {
      // In each round the next clip shows for longer: at first a blink, at the end all of it.
      float n = u_count, x = min(p * n, n - 1e-3), j = floor(x), f = fract(x), own = hash(vec2(j, u_seed)) - 0.5;
      float part = j >= n - 1.0 ? 1.0 : clamp((j + 0.6 + own * 0.8) / n, 0.12, 0.92), next = step(1.0 - part, f);
      if (p >= 1.0) next = 1.0;
      if (p <= 0.0) next = 0.0;
      float i = j * 2.0 + next, since = next > 0.5 ? f - 1.0 + part : f; // since the last jump
      float k = step(0.5, i) * step(i, 2.0 * n - 1.5), jump = hash(vec2(i, u_seed + 9.0));
      vec2 move = (vec2(hash(vec2(i, 2.0)), hash(vec2(i, 5.0))) - 0.5) * 0.5 * u_zoom / 100.0 * k;
      vec4 s = texture(T, mirrored(0.5 + move * 0.5 + (uv - 0.5) / (1.0 + u_zoom / 100.0 * jump * k)));
      vec3 c = un(s);
      if (jump < u_turned / 100.0 && k > 0.5) c = 1.0 - c;
      c = mix(c, u_tone, pow(max(0.0, 1.0 - since * 2.0), 2.0) * u_flash / 100.0 * k);
      o = re(c, s.a) * share(next);
    }`,
    },
  },
  {
    type: 'bars',
    name: 'Sound Bars',
    about: 'Bars jump like a level meter until they fill the frame',
    dirs: true,
    params: [
      whole('count', 'Bars', 16, [3, 80]),
      num('jump', 'Jump', 100, [0, 250], '%'),
      num('speed', 'Speed', 100, [20, 300], '%'),
      num('blocks', 'Blocks in a bar', 0, [0, 60], '', { step: 1, places: 0 }),
      percent('gap', 'Gaps', 12),
      num('cap', 'Tip', 3, [0, 15], '%'),
      color('tone', 'Tip color', '#3ee6c8'),
      color('tone2', 'Tip color at the end', '#8b7cff'),
    ],
    pass: {
      body: `void main() {
      float n = (dot(uv - 0.5, abs(uDir.yx)) + 0.5) * u_count, i = floor(n), f = abs(fract(n) - 0.5) * 2.0;
      float x = 1.0 - across(), k = mid(), at = p * 9.0 * u_speed / 100.0;
      float beat = pow(noise(vec2(at + i * 0.13, i * 1.7)), 1.5) * 0.9 + noise(vec2(at * 2.3, i * 3.1 + 9.0)) * 0.3 - 0.45;
      float cap = u_cap / 100.0, high1 = mix(-0.02, 1.02, p * p * (3.0 - 2.0 * p)) + beat * 0.55 * k * u_jump / 100.0;
      high1 = mix(high1, 1.02 + cap, smoothstep(0.88, 1.0, p));
      float y = u_blocks > 0.5 ? (floor(x * u_blocks) + 0.5) / u_blocks : x;
      float px = abs(dot(uDir.yx, uRes)) / u_count;
      float room = 1.0 - u_gap / 100.0 * (1.0 - smoothstep(0.7, 1.0, p)), slim = clamp((room - f) * px * 0.5 + 0.5, 0.0, 1.0);
      if (u_blocks > 0.5) slim *= step(abs(fract(x * u_blocks) - 0.5) * 2.0, room + 0.02);
      float m = smoothstep(0.0, 0.002, high1 - y) * slim, tip = cap <= 0.0 ? 0.0 : m * step(high1 - max(cap, u_blocks > 0.5 ? 1.0 / u_blocks : 0.0), y);
      tip *= smoothstep(0.0, 0.03, p) * step(p, 0.995);
      if (p >= 1.0) m = 1.0;
      if (p <= 0.0) m = 0.0;
      o = texture(T, uv) * share(m) * (1.0 - tip) + vec4(mix(u_tone, u_tone2, clamp(x, 0.0, 1.0)), 1.0) * tip * extra();
    }`,
    },
  },
];
