'use strict';
// Distortions that break the picture into pieces.
// How these are written: catalog.js and glsl.js.

const TILE_EFFECTS = [
  {
    type: 'pixelate',
    kind: 'video',
    group: 'Distortion',
    name: 'Mosaic',
    about: 'Tiles of flat color: squares, hexagons, triangles and more',
    demo: { size: 130, shape: 'hexagons', gap: 8, bevel: 40 },
    params: [
      pick('shape', 'Tiles', 'squares', [
        ['squares', 'Squares'],
        ['diamonds', 'Diamonds'],
        ['hexagons', 'Hexagons'],
        ['triangles', 'Triangles'],
        ['circles', 'Circles'],
      ]),
      num('size', 'Size', 24, [1, 400], 'px'),
      num('stretch', 'Stretch', 100, [10, 800], '%'),
      num('angle', 'Angle', 0, [-180, 180], '°'),
      num('gap', 'Gap', 0, [0, 90], '%'),
      pick('behind', 'Gaps show', 'color', [
        ['color', 'A color'],
        ['picture', 'The picture'],
        ['clear', 'Nothing'],
      ]),
      color('grout', 'Gap color', '#0b0b12'),
      num('cover', 'Tiles laid', 100, [0, 100], '%'),
      pick('order', 'Laid', 'random', [
        ['random', 'At random'],
        ['left', 'From the left'],
        ['down', 'From the top'],
        ['center', 'From the center'],
        ['bright', 'Bright parts first'],
      ]),
      num('bevel', 'Bevel', 0, [0, 100], '%'),
      num('uneven', 'Uneven shades', 0, [0, 100], '%'),
      num('shades', 'Shades', 0, [0, 24], '', { step: 0.1, whole: true }),
    ],
    passes: [
      {
        mip: true,
        body: `void main() {
      vec2 stretch = vec2(u_stretch / 100.0, 1.0), p = turn((uv - 0.5) * uRes / uPx, -u_angle) / stretch / u_size,
        mid, f;
      float edge; // 0 in the middle of a tile, 1 at its rim
      if (u_shape == 1.0) p = turn(p, 45.0);
      if (u_shape == 2.0) {
        vec2 s = vec2(1.0, 1.7320508), a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5;
        f = dot(a, a) < dot(b, b) ? a : b;
        edge = max(abs(f.x), dot(abs(f), vec2(0.5, 0.8660254))) * 2.0;
      } else if (u_shape == 3.0) {
        vec2 q = vec2(p.x - p.y * 0.5773503, p.y * 1.1547005), c = floor(q), r = q - c;
        bool upper = r.x + r.y > 1.0;
        vec2 m = c + (upper ? 2.0 / 3.0 : 1.0 / 3.0);
        if (upper) r = 1.0 - r;
        edge = 1.0 - 3.0 * min(min(r.x, r.y), 1.0 - r.x - r.y);
        f = p - vec2(m.x + m.y * 0.5, m.y * 0.8660254);
      } else {
        f = fract(p) - 0.5;
        edge = (u_shape == 4.0 ? length(f) : max(abs(f.x), abs(f.y))) * 2.0;
      }
      mid = p - f;
      vec2 id = floor(mid * 64.0 + 0.5), at = mid;
      if (u_shape == 1.0) at = turn(at, -45.0);
      vec2 home = turn(at * stretch * u_size, u_angle) * uPx / uRes + 0.5;
      vec4 plain = texture(T, uv), s = textureLod(T, clamp(home, 0.0, 1.0), max(0.0, log2(u_size * uPx) - 1.0));
      vec3 c = un(s);
      float turnOf = hash(id);
      if (u_order == 1.0) turnOf = home.x * 0.85 + turnOf * 0.15;
      if (u_order == 2.0) turnOf = home.y * 0.85 + turnOf * 0.15;
      if (u_order == 3.0) turnOf = length(home - 0.5) * 1.2 + turnOf * 0.15;
      if (u_order == 4.0) turnOf = 1.0 - lum(c);
      if (u_shades >= 2.0) c = floor(c * (u_shades - 1.0) + 0.5) / (u_shades - 1.0);
      c *= 1.0 + (hash(id + 5.0) - 0.5) * u_uneven / 100.0;
      c += dot(f, vec2(-0.7)) * u_bevel / 100.0 + smoothstep(0.75, 1.0, edge) * dot(f, vec2(-0.9)) * u_bevel / 100.0;
      float rim = 1.0 - u_gap / 100.0, soft = 1.5 / max(u_size * uPx * 0.5, 1.5);
      float tile = u_gap == 0.0 && u_shape != 4.0 ? 1.0 : 1.0 - smoothstep(rim - soft, rim, edge);
      vec4 gaps = u_behind == 0.0 ? vec4(u_grout, 1.0) * s.a : u_behind == 1.0 ? plain : vec4(0.0);
      bool laid = u_cover >= 100.0 || turnOf < u_cover / 100.0;
      o = laid ? mix(gaps, re(c, s.a), tile) : plain;
    }`,
      },
    ],
  },
  {
    type: 'tile',
    kind: 'video',
    group: 'Distortion',
    name: 'Repeat',
    about: 'A grid of copies that can slide',
    demo: { across: 3, down: 3 },
    params: [
      num('across', 'Across', 2, [1, 20], '×', { step: 0.05 }),
      num('down', 'Down', 2, [1, 20], '×', { step: 0.05 }),
      num('x', 'Slide across', 0, [-100, 100], '%', { soft: true }),
      num('y', 'Slide down', 0, [-100, 100], '%', { soft: true }),
      num('shift', 'Brick shift', 0, [0, 100], '%'),
      num('turn', 'Turn', 0, [-180, 180], '°'),
      num('gap', 'Gap', 0, [0, 90], '%'),
      pick('flip', 'Copies', 'same', [
        ['same', 'All the same'],
        ['mirror', 'Mirrored'],
      ]),
    ],
    passes: [
      {
        mip: true,
        body: `void main() {
      vec2 n = vec2(u_across, u_down), p = turn((uv - 0.5) * uRes, -u_turn) / uRes * n + 0.5 - vec2(u_x, u_y) / 100.0;
      p.x += mod(floor(p.y), 2.0) * u_shift / 100.0;
      vec2 cell = floor(p), q = fract(p);
      if (u_flip == 1.0) q = mix(q, 1.0 - q, mod(cell, 2.0));
      q = (q - 0.5) / (1.0 - u_gap / 100.0) + 0.5;
      vec2 in_ = step(vec2(0.0), q) * step(q, vec2(1.0));
      o = textureLod(T, q, max(0.0, log2(max(n.x, n.y)) - 0.5)) * in_.x * in_.y;
    }`,
      },
    ],
  },
  {
    type: 'slices',
    kind: 'video',
    group: 'Distortion',
    name: 'Slices',
    about: 'Cut into strips that slide apart',
    demo: { count: 9, amount: 45 },
    params: [
      num('count', 'Strips', 12, [1, 100], '', { step: 0.2, whole: true }),
      num('amount', 'Slide', 20, [-200, 200], '%'),
      num('angle', 'Angle', 0, [-180, 180], '°'),
      pick('order', 'Order', 'random', [
        ['random', 'Random'],
        ['zigzag', 'Every other one'],
        ['wave', 'Wave'],
        ['stairs', 'Stairs'],
      ]),
      num('speed', 'Movement', 0, [-10, 10], 'Hz'),
      num('seed', 'Variation', 1, [0, 100], '', { step: 0.2, whole: true }),
      pick('edges', 'Edges', 'wrap', [
        ['wrap', 'Wrap around'],
        ['clear', 'See-through'],
      ]),
    ],
    passes: [
      {
        body: `void main() {
      vec2 d = turn((uv - 0.5) * uRes, -u_angle) / uRes.y;
      float row = floor((d.y + 0.5) * u_count), t = uTime * u_speed, x = hash(vec2(row, u_seed)) * 2.0 - 1.0;
      if (u_order == 0.0) x = mix(x, sin(t * 2.0 * PI + x * 40.0) * abs(x), step(0.001, abs(u_speed)));
      if (u_order == 1.0) x = (mod(row, 2.0) * 2.0 - 1.0) * cos(t * 2.0 * PI);
      if (u_order == 2.0) x = sin((row / u_count + t) * 2.0 * PI);
      if (u_order == 3.0) x = (row + 0.5) / u_count * 2.0 - 1.0;
      d.x += x * u_amount / 100.0;
      vec2 p = turn(d * uRes.y, u_angle) / uRes + 0.5;
      o = u_edges == 0.0 ? texture(T, fract(p)) : inside(T, p);
    }`,
      },
    ],
  },
];
