'use strict';
// Bending, breaking up and moving the picture.
// How these are written: catalog.js and glsl.js.

const DISTORT_EFFECTS = [
  {
    type: 'ripple', kind: 'video', group: 'Distortion', name: 'Ripple', about: 'Rolling waves through the picture',
    demo: { height: 46, length: 420 },
    params: [
      num('height', 'Height', 18, 0, 200, 'px'),
      num('length', 'Wavelength', 260, 20, 1200, 'px'),
      num('speed', 'Speed', 0.5, -4, 4, 'Hz'),
      num('angle', 'Angle', 0, -180, 180, '°'),
    ],
    passes: [{ body: `void main() {
      vec2 along = turn(vec2(1, 0), u_angle), p = uv * uRes / uPx;
      float x = dot(p, along) / u_length - uTime * u_speed;
      float y = sin(x * 2.0 * PI) + 0.35 * sin(x * 2.0 * PI * 1.7 + 1.3);
      o = texture(T, mirrored((p + vec2(-along.y, along.x) * y * u_height) * uPx / uRes));
    }` }],
  },

  {
    type: 'bulge', kind: 'video', group: 'Distortion', name: 'Bulge', about: 'Swell out or pinch in',
    demo: { amount: 80 },
    params: [
      num('amount', 'Amount', 50, -100, 100, '%'),
      num('radius', 'Radius', 60, 5, 150, '%'),
      num('x', 'Center across', 50, 0, 100, '%'),
      num('y', 'Center down', 50, 0, 100, '%'),
    ],
    passes: [{ body: `void main() {
      vec2 c = vec2(u_x, u_y) / 100.0, d = (uv - c) * uRes;
      float R = u_radius / 100.0 * min(uRes.x, uRes.y), r = length(d) / R, k = u_amount / 100.0;
      if (r < 1.0 && r > 0.0) {
        float f = 1.0 - r * r;
        d *= k > 0.0 ? 1.0 - k * 0.75 * f * f : 1.0 - k * 1.2 * f * f;
      }
      o = texture(T, mirrored(c + d / uRes));
    }` }],
  },

  {
    type: 'twirl', kind: 'video', group: 'Distortion', name: 'Twirl', about: 'Spin the middle like water down a drain',
    demo: { angle: 160 },
    params: [
      num('angle', 'Angle', 90, -720, 720, '°'),
      num('radius', 'Radius', 70, 5, 150, '%'),
      num('x', 'Center across', 50, 0, 100, '%'),
      num('y', 'Center down', 50, 0, 100, '%'),
    ],
    passes: [{ body: `void main() {
      vec2 c = vec2(u_x, u_y) / 100.0, d = (uv - c) * uRes;
      float f = max(0.0, 1.0 - length(d) / (u_radius / 100.0 * min(uRes.x, uRes.y)));
      o = texture(T, mirrored(c + turn(d, u_angle * f * f) / uRes));
    }` }],
  },

  {
    type: 'mirror', kind: 'video', group: 'Distortion', name: 'Mirror',
      about: 'Reflect one side onto the other, or into a kaleidoscope',
    demo: { sides: 6 },
    params: [
      num('sides', 'Sides', 1, 1, 16, '', { step: 1, whole: true }),
      num('angle', 'Angle', 0, -180, 180, '°'),
    ],
    passes: [{ body: `void main() {
      vec2 d = turn((uv - 0.5) * uRes, -u_angle);
      if (u_sides < 1.5) d.x = -abs(d.x);
      else {
        float w = PI / u_sides, a = mod(atan(d.y, d.x), 2.0 * w);
        d = length(d) * vec2(cos(abs(a - w)), sin(abs(a - w)));
      }
      o = texture(T, mirrored(0.5 + turn(d, u_angle) / uRes));
    }` }],
  },

  {
    type: 'pixelate', kind: 'video', group: 'Distortion', name: 'Mosaic',
      about: 'Tiles of flat color: squares, hexagons, triangles and more',
    demo: { size: 130, shape: 'hexagons', gap: 8, bevel: 40 },
    params: [
      pick('shape', 'Tiles', 'squares',
        [['squares', 'Squares'], ['diamonds', 'Diamonds'], ['hexagons', 'Hexagons'], ['triangles', 'Triangles'],
          ['circles', 'Circles']]),
      num('size', 'Size', 24, 1, 400, 'px'),
      num('stretch', 'Stretch', 100, 10, 800, '%'),
      num('angle', 'Angle', 0, -180, 180, '°'),
      num('gap', 'Gap', 0, 0, 90, '%'),
      pick('behind', 'Gaps show', 'color', [['color', 'A color'], ['picture', 'The picture'], ['clear', 'Nothing']]),
      color('grout', 'Gap color', '#0b0b12'),
      num('cover', 'Tiles laid', 100, 0, 100, '%'),
      pick('order', 'Laid', 'random',
        [['random', 'At random'], ['left', 'From the left'], ['down', 'From the top'], ['center', 'From the center'],
          ['bright', 'Bright parts first']]),
      num('bevel', 'Bevel', 0, 0, 100, '%'),
      num('uneven', 'Uneven shades', 0, 0, 100, '%'),
      num('shades', 'Shades', 0, 0, 24, '', { step: 0.1, whole: true }),
    ],
    passes: [{ mip: true, body: `void main() {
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
    }` }],
  },

  {
    type: 'shake', kind: 'video', group: 'Distortion', name: 'Shake', about: 'Handheld wobble',
    demo: { amount: 60, turn: 5 },
    params: [
      num('amount', 'Amount', 14, 0, 120, 'px'),
      num('turn', 'Turn', 0.6, 0, 10, '°'),
      num('speed', 'Speed', 6, 0.2, 20, 'Hz'),
      num('zoom', 'Hide edges', 4, 0, 30, '%'),
    ],
    passes: [{ body: `void main() {
      float t = uTime * u_speed;
      vec2 off = (vec2(noise(vec2(t, 1.7)), noise(vec2(t, 9.2))) - 0.5) * 2.0 * u_amount * uPx;
      float a = (noise(vec2(t * 0.8, 5.5)) - 0.5) * 2.0 * u_turn;
      vec2 d = turn((uv - 0.5) * uRes / (1.0 + u_zoom / 100.0) + off, a);
      o = texture(T, mirrored(0.5 + d / uRes));
    }` }],
  },

  {
    type: 'lens', kind: 'video', group: 'Distortion', name: 'Fisheye',
      about: 'Bend the whole frame like a wide lens, or straighten one',
    demo: { amount: 70 },
    params: [
      num('amount', 'Bend', 40, -100, 100, '%'),
      num('zoom', 'Zoom', 100, 20, 300, '%'),
      num('fringe', 'Color fringe', 0, 0, 100, '%'),
      pick('edges', 'Edges', 'mirror', [['mirror', 'Mirror'], ['clear', 'See-through']]),
    ],
    passes: [{ body: `
    vec4 bent(float k) {
      vec2 d = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) / (u_zoom / 100.0);
      vec2 p = 0.5 + d * (1.0 + k * (dot(d, d) * 1.6 - (k > 0.0 ? 0.0 : 0.3))) / vec2(uRes.x / uRes.y, 1.0);
      return u_edges == 0.0 ? texture(T, mirrored(p)) : inside(T, p);
    }
    void main() {
      float k = u_amount / 100.0, f = u_fringe / 100.0 * 0.15;
      vec4 r = bent(k + f), g = bent(k), b = bent(k - f);
      o = vec4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));
    }` }],
  },

  {
    type: 'tile', kind: 'video', group: 'Distortion', name: 'Repeat', about: 'A grid of copies that can slide',
    demo: { across: 3, down: 3 },
    params: [
      num('across', 'Across', 2, 1, 20, '×', { step: 0.05 }),
      num('down', 'Down', 2, 1, 20, '×', { step: 0.05 }),
      num('x', 'Slide across', 0, -100, 100, '%', { soft: true }),
      num('y', 'Slide down', 0, -100, 100, '%', { soft: true }),
      num('shift', 'Brick shift', 0, 0, 100, '%'),
      num('turn', 'Turn', 0, -180, 180, '°'),
      num('gap', 'Gap', 0, 0, 90, '%'),
      pick('flip', 'Copies', 'same', [['same', 'All the same'], ['mirror', 'Mirrored']]),
    ],
    passes: [{ mip: true, body: `void main() {
      vec2 n = vec2(u_across, u_down), p = turn((uv - 0.5) * uRes, -u_turn) / uRes * n + 0.5 - vec2(u_x, u_y) / 100.0;
      p.x += mod(floor(p.y), 2.0) * u_shift / 100.0;
      vec2 cell = floor(p), q = fract(p);
      if (u_flip == 1.0) q = mix(q, 1.0 - q, mod(cell, 2.0));
      q = (q - 0.5) / (1.0 - u_gap / 100.0) + 0.5;
      vec2 in_ = step(vec2(0.0), q) * step(q, vec2(1.0));
      o = textureLod(T, q, max(0.0, log2(max(n.x, n.y)) - 0.5)) * in_.x * in_.y;
    }` }],
  },

  {
    type: 'slices', kind: 'video', group: 'Distortion', name: 'Slices', about: 'Cut into strips that slide apart',
    demo: { count: 9, amount: 45 },
    params: [
      num('count', 'Strips', 12, 1, 100, '', { step: 0.2, whole: true }),
      num('amount', 'Slide', 20, -200, 200, '%'),
      num('angle', 'Angle', 0, -180, 180, '°'),
      pick('order', 'Order', 'random',
        [['random', 'Random'], ['zigzag', 'Every other one'], ['wave', 'Wave'], ['stairs', 'Stairs']]),
      num('speed', 'Movement', 0, -10, 10, 'Hz'),
      num('seed', 'Variation', 1, 0, 100, '', { step: 0.2, whole: true }),
      pick('edges', 'Edges', 'wrap', [['wrap', 'Wrap around'], ['clear', 'See-through']]),
    ],
    passes: [{ body: `void main() {
      vec2 d = turn((uv - 0.5) * uRes, -u_angle) / uRes.y;
      float row = floor((d.y + 0.5) * u_count), t = uTime * u_speed, x = hash(vec2(row, u_seed)) * 2.0 - 1.0;
      if (u_order == 0.0) x = mix(x, sin(t * 2.0 * PI + x * 40.0) * abs(x), step(0.001, abs(u_speed)));
      if (u_order == 1.0) x = (mod(row, 2.0) * 2.0 - 1.0) * cos(t * 2.0 * PI);
      if (u_order == 2.0) x = sin((row / u_count + t) * 2.0 * PI);
      if (u_order == 3.0) x = (row + 0.5) / u_count * 2.0 - 1.0;
      d.x += x * u_amount / 100.0;
      vec2 p = turn(d * uRes.y, u_angle) / uRes + 0.5;
      o = u_edges == 0.0 ? texture(T, fract(p)) : inside(T, p);
    }` }],
  },

  {
    type: 'haze', kind: 'video', group: 'Distortion', name: 'Heat Haze', about: 'Air shimmering over something hot',
    demo: { amount: 60, size: 130 },
    params: [
      num('amount', 'Amount', 12, 0, 200, 'px'),
      num('size', 'Size', 90, 5, 600, 'px'),
      num('speed', 'Speed', 100, -400, 400, '%'),
      num('rise', 'Rise', 100, -400, 400, '%'),
    ],
    passes: [{ body: `void main() {
      vec2 p = uv * uRes / uPx / u_size; float t = uTime * u_speed / 100.0;
      p.y += uTime * u_rise / 100.0 * 1.5;
      vec2 n = vec2(noise(p + t), noise(p + 40.0 - t)) + 0.5
        * vec2(noise(p * 2.1 - t), noise(p * 2.1 + 80.0 + t)) - 0.75;
      o = texture(T, mirrored(uv + n * u_amount * uPx / uRes));
    }` }],
  },

  {
    type: 'glass', kind: 'video', group: 'Distortion', name: 'Ribbed Glass',
      about: 'Seen through ridged or frosted glass',
    demo: { size: 130, bend: 110 },
    params: [
      pick('kind', 'Glass', 'ribs',
        [['ribs', 'Ribs'], ['blocks', 'Blocks'], ['drops', 'Bubbles'], ['frost', 'Frosted']]),
      num('size', 'Size', 60, 4, 400, 'px'),
      num('bend', 'Bend', 60, 0, 300, '%'),
      num('angle', 'Angle', 0, -180, 180, '°'),
      num('shine', 'Shine', 25, 0, 100, '%'),
    ],
    passes: [{ body: `void main() {
      vec2 d = turn((uv - 0.5) * uRes / uPx, -u_angle) / u_size, f = fract(d) - 0.5, push = vec2(f.x, 0.0);
      if (u_kind == 1.0) push = f;
      if (u_kind == 2.0) push = f * smoothstep(0.5, 0.42, length(f)) * 1.6;
      if (u_kind == 3.0) push = (vec2(hash(floor(d * 60.0)), hash(floor(d * 60.0) + 17.0)) - 0.5) * 0.8;
      vec2 p = uv + turn(push * u_size * u_bend / 100.0, u_angle) * uPx / uRes;
      vec4 s = texture(T, mirrored(p));
      float light = u_kind == 3.0 ? 0.0 : (u_kind == 0.0 ? pow(abs(f.x) * 2.0, 6.0)
        * sign(-f.x) : dot(push, vec2(-1.2)));
      o = vec4(clamp(s.rgb + light * u_shine / 100.0 * 0.5 * s.a, 0.0, s.a), s.a);
    }` }],
  },

  {
    type: 'tunnel', kind: 'video', group: 'Distortion', name: 'Tunnel',
      about: 'Wraps the picture into a tube or a tiny planet',
    demo: { kind: 'planet' },
    params: [
      pick('kind', 'Shape', 'tunnel', [['tunnel', 'Tunnel'], ['planet', 'Tiny planet']]),
      num('fly', 'Fly', 20, -200, 200, '%'),
      num('spin', 'Spin', 0, -720, 720, '°'),
      num('repeat', 'Repeats', 2, 1, 12, '×', { step: 0.05, whole: true }),
      num('size', 'Size', 50, 5, 200, '%'),
      num('dark', 'Dark center', 60, 0, 100, '%'),
    ],
    passes: [{ body: `void main() {
      vec2 d = turn((uv - 0.5) * uRes / uRes.y, -u_spin);
      float r = length(d) + 1e-4, a = atan(d.y, d.x) / (2.0 * PI) + 0.25;
      vec2 p = u_kind == 0.0 ? vec2(a * u_repeat * 2.0, u_size / 100.0 * 0.5 / r + uTime * u_fly / 100.0) : vec2(a
        * 2.0, 1.0 - (r - 0.08) / (u_size / 100.0 * 1.3));
      if (u_kind == 1.0) p = vec2(p.x + uTime * u_fly / 100.0, clamp(p.y, 0.0, 1.0));
      p = u_kind == 0.0 ? mirrored(p) : vec2(mirrored(p).x, p.y);
      vec4 s = textureLod(T, p, 0.0);
      o = vec4(s.rgb * (u_kind == 0.0 ? mix(1.0, smoothstep(0.0, 0.45, r), u_dark / 100.0) : 1.0), s.a);
    }` }],
  },
];
