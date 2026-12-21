'use strict';
// The look of every picture effect and transition, as WebGL shaders (GLSL).
// Each effect is one or more passes over the picture. In every pass:
//   T        the picture so far          O      the picture as the effect got it
//   S        what an earlier pass marked `save` made
//   uv       0..1, y down                uRes   size in output pixels
//   uPx      output pixels per project pixel, so sizes look the same at any size
//   uTime    seconds into the clip's media
// and each control arrives as u_<key>. Colors are premultiplied by alpha:
// use un() to get the plain color and re() to put it back.

const GLSL_HEAD = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D T, O, S;
uniform vec2 uRes;
uniform float uPx, uTime;
const float PI = 3.14159265;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
vec4 inside(sampler2D s, vec2 p) { // see-through outside the frame
  vec2 e = step(vec2(0.0), p) * step(p, vec2(1.0));
  return texture(s, p) * e.x * e.y;
}
vec2 mirrored(vec2 p) { return 1.0 - abs(1.0 - mod(p, 2.0)); }
vec3 un(vec4 c) { return c.a > 0.0 ? c.rgb / c.a : vec3(0.0); }
vec4 re(vec3 c, float a) { return vec4(clamp(c, 0.0, 1.0) * a, a); }
float lum(vec3 c) { return dot(c, LUMA); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec2 turn(vec2 v, float deg) { float a = radians(deg), c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
vec3 screened(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - b); }
`;

// A smooth Gaussian blur in two passes; reads from smaller copies of the
// picture (mipmaps) so that wide blurs stay smooth. R is the radius in output pixels.
const blurPass = (R, dir) => ({
  mip: true,
  body: `void main() {
    float r = ${R};
    if (r < 0.3) { o = texture(T, uv); return; }
    float gap = r / 10.0, lod = max(0.0, log2(gap));
    vec4 c = vec4(0.0); float w = 0.0;
    for (int i = -14; i <= 14; i++) {
      float x = float(i) / 7.0, g = exp(-x * x * 1.2);
      c += textureLod(T, uv + ${dir} * float(i) * gap / uRes, lod) * g; w += g;
    }
    o = c / w;
  }`,
});
const blurBoth = (R) => [blurPass(R, 'vec2(1, 0)'), blurPass(R, 'vec2(0, 1)')];

// type -> passes. (transform, opacity and blend are done when layers are stacked.)
const FX_PASSES = {
  light: [{ body: `void main() {
    vec4 s = texture(T, uv);
    vec3 c = pow(un(s), vec3(2.2)) * exp2(u_exposure);
    c = pow(c, vec3(1.0 / 2.2));
    float over = max(max(c.r, c.g), c.b); // roll bright parts off instead of clipping them flat
    if (over > 0.9 && u_exposure > 0.0) c *= (0.9 + 0.1 * (1.0 - exp(-(over - 0.9) * 10.0))) / over;
    float k = u_contrast / 100.0;
    c = k >= 0.0 ? mix(c, c * c * (3.0 - 2.0 * c), k) + (c - 0.5) * k * 0.25 : mix(c, vec3(0.5), -k * 0.75);
    float l = clamp(lum(c), 0.0, 1.0);
    float n = l + u_shadows / 100.0 * 1.6 * l * pow(1.0 - l, 3.0) + u_highlights / 100.0 * 1.6 * (1.0 - l) * l * l * l;
    c *= l > 0.001 ? n / l : 1.0;
    c += u_blacks / 100.0 * 0.25 * pow(1.0 - clamp(c, 0.0, 1.0), vec3(3.0)) + u_whites / 100.0 * 0.25 * pow(clamp(c, 0.0, 1.0), vec3(3.0));
    o = re(c, s.a);
  }` }],

  color: [{ body: `void main() {
    vec4 s = texture(T, uv);
    vec3 c = un(s);
    float before = lum(c), w = u_warmth / 100.0, t = u_tint / 100.0;
    c *= vec3(1.0 + 0.28 * w + 0.1 * t, 1.0 - 0.18 * t, 1.0 - 0.32 * w + 0.1 * t);
    c *= before / max(lum(c), 1e-4);
    if (u_hue != 0.0) { // turn the color around the grey axis
      float a = radians(u_hue); vec3 g = vec3(0.57735);
      c = c * cos(a) + cross(g, c) * sin(a) + g * dot(g, c) * (1.0 - cos(a));
    }
    float l = lum(c), sat = max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
    c = mix(vec3(l), c, max(0.0, 1.0 + u_saturation / 100.0));
    c = mix(vec3(l), c, max(0.0, 1.0 + u_vibrance / 100.0 * (1.0 - clamp(sat, 0.0, 1.0))));
    o = re(c, s.a);
  }` }],

  threetone: [{ body: `void main() {
    vec4 s = texture(T, uv);
    vec3 c = un(s);
    float l = clamp(lum(c), 0.0, 1.0), lo = pow(1.0 - l, 2.0), hi = l * l, mid = 1.0 - lo - hi;
    vec3 push = (u_shadows - lum(u_shadows)) * lo + (u_mids - lum(u_mids)) * mid + (u_highlights - lum(u_highlights)) * hi;
    float lift = (lum(u_shadows) - 0.502) * lo + (lum(u_mids) - 0.502) * mid + (lum(u_highlights) - 0.502) * hi;
    o = re(c + (push + lift * 0.5) * u_amount / 100.0, s.a);
  }` }],

  mono: [{ body: `void main() {
    vec4 s = texture(T, uv);
    vec3 c = un(s), k = LUMA + vec3(u_reds, u_greens, u_blues) / 100.0 * 0.5;
    float g = lum(c) + dot(c - vec3(min(min(c.r, c.g), c.b)), k - LUMA);
    o = re(mix(c, vec3(g), u_amount / 100.0), s.a);
  }` }],

  invert: [{ body: `void main() { vec4 s = texture(T, uv); vec3 c = un(s); o = re(mix(c, 1.0 - c, u_amount / 100.0), s.a); }` }],

  gradmap: [{ body: `void main() {
    vec4 s = texture(T, uv);
    vec3 c = un(s); float l = clamp(lum(c), 0.0, 1.0);
    vec3 g = l < 0.5 ? mix(u_dark, u_mid, l * 2.0) : mix(u_mid, u_bright, l * 2.0 - 1.0);
    o = re(mix(c, g, u_amount / 100.0), s.a);
  }` }],

  gradwash: [{ body: `void main() {
    vec4 s = texture(T, uv);
    vec3 c = un(s);
    vec2 d = turn(vec2(1, 0), u_angle);
    float p = dot((uv - 0.5) * uRes, d) / (abs(d.x) * uRes.x + abs(d.y) * uRes.y) + 0.5;
    vec3 g = mix(u_from, u_to, smoothstep(0.0, 1.0, p)), m = g;
    if (u_mode == 1.0) m = screened(c, g);
    if (u_mode == 2.0) m = c * g;
    if (u_mode == 3.0) m = mix(2.0 * c * g, 1.0 - 2.0 * (1.0 - c) * (1.0 - g), step(0.5, c));
    if (u_mode == 4.0) m = g + (lum(c) - lum(g));
    o = re(mix(c, m, u_amount / 100.0), s.a);
  }` }],

  split: [{ body: `void main() {
    vec2 d = turn(vec2(u_amount * uPx, 0.0), u_angle) / uRes;
    vec4 r = inside(T, uv - d), g = texture(T, uv), b = inside(T, uv + d);
    o = vec4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));
  }` }],

  prism: [{ body: `void main() {
    vec2 d = uv - 0.5;
    float edge = smoothstep(u_center / 100.0 * 0.7, 0.75, length(d));
    vec3 c = vec3(0.0), w = vec3(0.0); float a = 0.0;
    for (int i = 0; i < 16; i++) {
      float x = float(i) / 15.0;
      vec3 k = clamp(vec3(1.0 - abs(x - 0.15) * 2.6, 1.0 - abs(x - 0.5) * 2.6, 1.0 - abs(x - 0.85) * 2.6), 0.0, 1.0);
      vec4 s = texture(T, clamp(0.5 + d * (1.0 + (x - 0.5) * edge * u_amount / 100.0 * 0.6), 0.0, 1.0));
      c += s.rgb * k; w += k; a += s.a / 16.0;
    }
    c /= w;
    o = vec4(min(c, vec3(1.0)), max(a, max(c.r, max(c.g, c.b))));
  }` }],

  blur: blurBoth('u_radius * uPx'),

  motionblur: [{ mip: true, body: `void main() {
    float len = u_length * uPx, lod = max(0.0, log2(len / 40.0));
    vec2 d = turn(vec2(len, 0.0), u_angle) / uRes;
    vec4 c = vec4(0.0);
    for (int i = 0; i < 40; i++) c += textureLod(T, uv + d * ((float(i) + 0.5) / 40.0 - 0.5), lod);
    o = c / 40.0;
  }` }],

  glow: [
    { body: `void main() { vec4 s = texture(T, uv); float l = lum(s.rgb), f = u_from / 100.0; o = vec4(s.rgb * smoothstep(f - 0.1, f + 0.25, l), s.a); }` },
    ...blurBoth('u_radius * uPx'),
    { body: `void main() {
      vec4 s = texture(O, uv);
      vec3 g = texture(T, uv).rgb * u_tone * u_amount / 100.0 * 1.6;
      vec3 c = screened(clamp(s.rgb, 0.0, 1.0), clamp(g, 0.0, 1.0));
      o = vec4(c, max(s.a, max(c.r, max(c.g, c.b))));
    }` },
  ],

  sharpen: [...blurBoth('u_radius * uPx'), { body: `void main() {
    vec4 s = texture(O, uv);
    o = vec4(clamp(s.rgb + (s.rgb - texture(T, uv).rgb) * u_amount / 100.0, 0.0, s.a), s.a);
  }` }],

  ripple: [{ body: `void main() {
    vec2 along = turn(vec2(1, 0), u_angle), p = uv * uRes / uPx;
    float x = dot(p, along) / u_length - uTime * u_speed;
    float y = sin(x * 2.0 * PI) + 0.35 * sin(x * 2.0 * PI * 1.7 + 1.3);
    o = texture(T, mirrored((p + vec2(-along.y, along.x) * y * u_height) * uPx / uRes));
  }` }],

  bulge: [{ body: `void main() {
    vec2 c = vec2(u_x, u_y) / 100.0, d = (uv - c) * uRes;
    float R = u_radius / 100.0 * min(uRes.x, uRes.y), r = length(d) / R, k = u_amount / 100.0;
    if (r < 1.0 && r > 0.0) {
      float f = 1.0 - r * r;
      d *= k > 0.0 ? 1.0 - k * 0.75 * f * f : 1.0 - k * 1.2 * f * f;
    }
    o = texture(T, mirrored(c + d / uRes));
  }` }],

  twirl: [{ body: `void main() {
    vec2 c = vec2(u_x, u_y) / 100.0, d = (uv - c) * uRes;
    float f = max(0.0, 1.0 - length(d) / (u_radius / 100.0 * min(uRes.x, uRes.y)));
    o = texture(T, mirrored(c + turn(d, u_angle * f * f) / uRes));
  }` }],

  mirror: [{ body: `void main() {
    vec2 d = turn((uv - 0.5) * uRes, -u_angle);
    if (u_sides < 1.5) d.x = -abs(d.x);
    else {
      float w = PI / u_sides, a = mod(atan(d.y, d.x), 2.0 * w);
      d = length(d) * vec2(cos(abs(a - w)), sin(abs(a - w)));
    }
    o = texture(T, mirrored(0.5 + turn(d, u_angle) / uRes));
  }` }],

  pixelate: [{ mip: true, body: `void main() {
    float s = max(1.0, u_size * uPx);
    vec2 p = (floor((uv - 0.5) * uRes / s) + 0.5) * s / uRes + 0.5;
    o = textureLod(T, clamp(p, 0.0, 1.0), max(0.0, log2(s) - 1.0));
  }` }],

  shake: [{ body: `void main() {
    float t = uTime * u_speed;
    vec2 off = (vec2(noise(vec2(t, 1.7)), noise(vec2(t, 9.2))) - 0.5) * 2.0 * u_amount * uPx;
    float a = (noise(vec2(t * 0.8, 5.5)) - 0.5) * 2.0 * u_turn;
    vec2 d = turn((uv - 0.5) * uRes / (1.0 + u_zoom / 100.0) + off, a);
    o = texture(T, mirrored(0.5 + d / uRes));
  }` }],

  grain: [{ body: `void main() {
    vec4 s = texture(T, uv);
    vec2 p = uv * uRes / uPx / u_size; float f = floor(uTime * 24.0);
    vec2 q = p + vec2(hash(vec2(f, 3.1)), hash(vec2(f, 7.7))) * 511.0;
    vec3 n = vec3(noise(q), noise(q + 71.3), noise(q + 173.9)) + 0.5 * vec3(hash(floor(q)), hash(floor(q) + 19.0), hash(floor(q) + 53.0)) - 0.75;
    n = mix(vec3(n.r), n, u_hue / 100.0);
    vec3 c = un(s); float l = lum(c);
    o = re(c + n * u_amount / 100.0 * (0.25 + 0.75 * (1.0 - abs(2.0 * l - 1.0))) * 0.7, s.a);
  }` }],

  vignette: [{ body: `void main() {
    vec4 s = texture(T, uv);
    float r = length((uv - 0.5) * 2.0) / 1.4142, a = u_size / 100.0, w = u_soft / 100.0;
    float v = smoothstep(a - w * 0.5, a + w * 0.5 + 0.001, r) * u_amount / 100.0;
    vec3 c = un(s);
    o = re(v > 0.0 ? c * (1.0 - v) : mix(c, vec3(1.0), -v), s.a);
  }` }],

  tape: [{ body: `void main() {
    float k = u_amount / 100.0, line = floor(uv.y * uRes.y / uPx / 3.0), f = floor(uTime * 24.0);
    float wob = (noise(vec2(line * 0.04, f * 0.35)) - 0.5) * 10.0 * k + (hash(vec2(line, f)) - 0.5) * 2.5 * k;
    float band = smoothstep(0.06, 0.0, abs(fract(uv.y + uTime * 0.09) - 0.5) - 0.02) * k;
    wob += band * (hash(vec2(line, f + 5.0)) - 0.3) * 60.0;
    vec2 p = uv + vec2(wob * uPx / uRes.x, 0.0);
    vec4 s = texture(T, clamp(p, 0.0, 1.0));
    vec3 soft = vec3(0.0); // color smears sideways, brightness stays sharp
    for (int i = 0; i < 9; i++) soft += un(texture(T, clamp(p - vec2(float(i) * 5.0 * u_bleed / 100.0 * uPx / uRes.x, 0.0), 0.0, 1.0))) / 9.0;
    vec3 c = un(s); c = soft + (lum(c) - lum(soft));
    c = mix(c, vec3(lum(c)), 0.2 * k) * vec3(1.0 + 0.05 * k, 1.0, 1.0 - 0.06 * k) + 0.05 * k;
    c += (hash(vec2(floor(uv.x * uRes.x / uPx / 3.0), line + f * 37.0)) - 0.5) * (0.12 * k + band * 0.5);
    c *= 1.0 - u_lines / 100.0 * 0.55 * (0.5 + 0.5 * cos(uv.y * uRes.y / uPx / 6.0 * 2.0 * PI));
    o = re(c, s.a);
  }` }],

  driftwave: [{ body: `
  float swell(vec2 p, float t) {
    float h = 0.0, a = 1.0;
    for (int i = 0; i < 4; i++) {
      p += vec2(sin(p.y * 1.3 + t), cos(p.x * 1.1 - t * 0.7)) * 0.6;
      h += a * sin(p.x + p.y * 0.6 + t); p = turn(p, 37.0) * 1.6; a *= 0.5;
    }
    return h;
  }
  void main() {
    vec2 p = (uv - 0.5) * uRes / uRes.y / (0.04 + u_size / 100.0 * 0.32);
    float t = uTime * u_speed / 100.0 * 2.0, e = 0.05;
    float h = swell(p, t);
    vec2 g = vec2(swell(p + vec2(e, 0), t) - h, swell(p + vec2(0, e), t) - h) / e;
    vec2 d = g * u_amount / 100.0 * 0.028 * vec2(uRes.y / uRes.x, 1.0);
    float crest = smoothstep(0.55, 1.6, h) * u_light / 100.0;
    vec4 r = texture(T, mirrored(uv + d * (1.0 + 0.5 * u_light / 100.0)));
    vec4 m = texture(T, mirrored(uv + d));
    vec4 b = texture(T, mirrored(uv + d * (1.0 - 0.5 * u_light / 100.0)));
    vec3 c = vec3(r.r, m.g, b.b);
    vec3 shine = mix(vec3(0.545, 0.486, 1.0), vec3(0.243, 0.902, 0.784), 0.5 + 0.5 * sin(h * 2.0 + p.x));
    c = mix(c, screened(clamp(c, 0.0, 1.0), shine * crest * (0.3 + 0.7 * lum(c))), m.a);
    o = vec4(c, max(m.a, max(c.r, max(c.g, c.b))));
  }` }],

  undertow: [{ mip: true, body: `void main() {
    vec2 d = (uv - 0.5) * uRes; float pull = u_amount / 100.0, w = 0.0, lod = max(0.0, log2(length(d) * pull / 48.0));
    vec4 c = vec4(0.0); vec3 hot = vec3(0.0);
    float j = hash(gl_FragCoord.xy) / 48.0;
    for (int i = 0; i < 48; i++) {
      float x = float(i) / 48.0 + j, k = 1.0 - x * 0.8;
      vec4 s = textureLod(T, mirrored(0.5 + turn(d * (1.0 - x * pull * 0.75), x * u_swirl * 0.9) / uRes), lod);
      c += s * k; hot = max(hot, s.rgb * (1.0 - x)); w += k;
    }
    vec4 s = texture(T, uv);
    c = mix(s, c / w, clamp(pull * 3.0, 0.0, 1.0) * smoothstep(0.0, 0.25, length(d) / uRes.y));
    vec3 g = hot * hot * mix(vec3(0.243, 0.902, 0.784), vec3(0.545, 0.486, 1.0), clamp(length(d) / uRes.y, 0.0, 1.0));
    c.rgb = screened(clamp(c.rgb, 0.0, 1.0), g * u_glow / 100.0 * pull);
    o = vec4(c.rgb, max(c.a, max(c.r, max(c.g, c.b))));
  }` }],

  neon: [
    { body: `void main() {
      vec2 e = max(1.0, 1.5 * uPx) / uRes;
      #define L(x, y) lum(texture(T, uv + vec2(x, y) * e).rgb)
      float a = L(-1, -1), b = L(0, -1), c = L(1, -1), d = L(-1, 0), f = L(1, 0), g = L(-1, 1), h = L(0, 1), i = L(1, 1);
      float edge = length(vec2(c + 2.0 * f + i - a - 2.0 * d - g, g + 2.0 * h + i - a - 2.0 * b - c));
      float side = 0.5 + 0.5 * sin(uv.x * 3.0 + uv.y * 4.0 + uTime * 0.8);
      o = vec4(mix(u_a, u_b, smoothstep(0.2, 0.8, side)) * smoothstep(0.12, 0.7, edge), 1.0);
    }`, save: true },
    ...blurBoth('16.0 * uPx'),
    { body: `void main() {
      vec4 s = texture(O, uv);
      vec3 line = texture(S, uv).rgb, halo = texture(T, uv).rgb;
      vec3 c = s.rgb * (1.0 - u_dim / 100.0);
      c = screened(c, clamp((line + halo * 2.2) * u_amount / 100.0, 0.0, 1.0));
      o = vec4(c, max(s.a, max(c.r, max(c.g, c.b))));
    }` },
  ],

  glitch: [{ body: `void main() {
    float k = u_amount / 100.0, f = floor(uTime * u_speed);
    float live = step(1.0 - (0.15 + 0.85 * u_rate / 100.0), hash(vec2(f, 11.0)));
    vec2 p = uv; float row = floor(uv.y * (4.0 + 20.0 * hash(vec2(f, 2.0))));
    float torn = step(1.0 - 0.45 * k, hash(vec2(row, f))) * live;
    p.x += torn * (hash(vec2(row, f + 1.0)) - 0.5) * 0.35 * k;
    vec2 cell = floor(uv * vec2(10.0, 14.0));
    float bad = step(1.0 - 0.12 * k, hash(cell + f * 3.0)) * live;
    p += bad * (vec2(hash(cell + f), hash(cell + f + 9.0)) - 0.5) * 0.3 * k;
    float d = (0.004 + 0.02 * torn + 0.02 * bad) * k * live;
    vec4 r = texture(T, mirrored(p + vec2(d, 0))), g = texture(T, mirrored(p)), b = texture(T, mirrored(p - vec2(d, 0)));
    vec3 c = vec3(r.r, g.g, b.b);
    c = mix(c, c.gbr, bad * step(0.6, hash(cell + f + 4.0)));
    c *= 1.0 - 0.15 * k * live * step(0.5, fract(uv.y * uRes.y / uPx / 4.0));
    o = vec4(min(c, vec3(1.0)), max(g.a, max(c.r, max(c.g, c.b))));
  }` }],
};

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
float seen(float from, float to) { float s = smoothstep(from, to, p); return uIn > 0.5 ? s : 1.0 - s; } // a dissolve between two moments
float across() { return dot(uv - 0.5, -uDir) + 0.5; } // 0 where the move ends up, 1 where it starts
`;
const throughColor = (c) => ({ body: `void main() {
  float cut = uIn > 0.5 ? step(0.5, p) : 1.0 - step(0.5, p), k = 1.0 - abs(2.0 * p - 1.0);
  if (uAlone > 0.5) { cut = 1.0; k = uIn > 0.5 ? 1.0 - p : p; }
  vec4 s = texture(T, uv);
  o = mix(s, vec4(vec3(${c}), 1.0), smoothstep(0.0, 1.0, k)) * cut;
}` });
const TRANSITION_PASSES = {
  black: throughColor('0.0'),
  white: throughColor('1.0'),
  wipe: { body: `void main() {
    float w = 0.06, m = smoothstep(0.0, w, across() - (1.0 - ease(p)) * (1.0 + w) + w);
    o = texture(T, uv) * (uIn > 0.5 ? m : 1.0 - m);
  }` },
  slide: { body: `void main() {
    float e = ease(p);
    if (uIn > 0.5) { o = inside(T, uv + uDir * (1.0 - e)); return; }
    if (uAlone > 0.5) { o = inside(T, uv - uDir * e); return; }
    vec2 q = uv + uDir * (1.0 - e), k = step(vec2(0.0), q) * step(q, vec2(1.0)); // covered by the one sliding in
    o = texture(T, uv) * (1.0 - k.x * k.y);
  }` },
  push: { body: `void main() { float e = ease(p); o = inside(T, uv + uDir * (uIn > 0.5 ? 1.0 - e : -e)); }` },
  whip: { mip: true, body: `void main() {
    float e = ease(p), off = uIn > 0.5 ? 1.0 - e : -e, len = sin(PI * p) * 0.45;
    vec4 c = vec4(0.0);
    for (int i = 0; i < 32; i++) {
      vec2 q = uv + uDir * (off + len * ((float(i) + 0.5) / 32.0 - 0.5)), k = step(vec2(0.0), q) * step(q, vec2(1.0));
      c += textureLod(T, q, max(0.0, log2(len * uRes.x / 32.0))) * k.x * k.y;
    }
    o = c / 32.0;
  }` },
  zoom: { mip: true, body: `void main() {
    float e = ease(p), z = uIn > 0.5 ? mix(0.45, 1.0, e) : mix(1.0, 2.6, e), len = sin(PI * p) * 0.3;
    vec4 c = vec4(0.0);
    for (int i = 0; i < 24; i++) {
      float x = 1.0 + len * ((float(i) + 0.5) / 24.0 - 0.5);
      c += textureLod(T, mirrored(0.5 + (uv - 0.5) / z * x), max(0.0, log2(len * uRes.x / 48.0)));
    }
    o = c / 24.0 * seen(0.3, 0.7);
  }` },
  defocus: { mip: true, body: `void main() {
    float r = (uAlone > 0.5 ? (uIn > 0.5 ? 1.0 - p : p) : sin(PI * p)) * 70.0 * uPx, w = 0.0;
    vec4 c = vec4(0.0);
    for (int i = 0; i < 72; i++) { // points on a disc, like a lens out of focus
      float a = float(i) * 2.399963, q = sqrt((float(i) + 0.5) / 72.0);
      vec4 s = textureLod(T, mirrored(uv + vec2(cos(a), sin(a)) * q * r / uRes), max(0.0, log2(r / 8.0)));
      float k = 1.0 + 3.0 * pow(lum(s.rgb), 4.0); c += s * k; w += k;
    }
    o = c / w * (uAlone > 0.5 ? seen(0.0, 1.0) : seen(0.3, 0.7));
  }` },
  break: { body: `void main() {
    float aspect = abs(uDir.x) > 0.5 ? uRes.x / uRes.y : uRes.y / uRes.x; // everything below is in frame heights
    float side = dot(uv, vec2(-uDir.y, uDir.x));
    float roll = 0.07 * sin(side * 5.0 + p * 5.0) + 0.03 * sin(side * 11.0 - p * 9.0 + 1.0);
    float x = across() * aspect + roll - mix(aspect + 0.12, -0.55, ease(p)); // 0 at the wave's front, growing behind it
    float body = 0.42, back = x / body; // the wave: 0 front, 1 where the water has drained off
    vec2 grain = vec2(side * 9.0, across() * aspect * 9.0);
    float lace = noise(grain * 2.0 + vec2(0.0, p * 6.0)) * 0.6 + noise(grain * 5.0 - vec2(0.0, p * 9.0)) * 0.4;
    float ragged = (lace - 0.5) * 0.05;
    float wet = smoothstep(0.0, 0.006, x + ragged * 0.5);        // inside the wave or behind it
    float clear = smoothstep(0.55, 1.0, back + (lace - 0.5) * 0.5); // the water has gone
    vec2 bend = uDir * (1.0 - clear) * 0.05 * sin(back * 5.0 + roll * 20.0);
    vec4 s = texture(T, mirrored(uv + bend));
    vec3 water = mix(vec3(0.62, 0.98, 0.92), mix(vec3(0.16, 0.72, 0.70), vec3(0.36, 0.30, 0.86), smoothstep(0.15, 0.8, back)), smoothstep(0.0, 0.22, back));
    water += 0.10 * sin(back * 26.0 + lace * 7.0 + roll * 30.0) * (1.0 - back);
    float foam = smoothstep(0.10, 0.0, x + ragged) + smoothstep(0.62, 0.78, lace) * smoothstep(0.9, 0.1, back) * 0.8
      + smoothstep(0.12, 0.0, abs(back - 0.75 - (lace - 0.5) * 0.4)) * 0.5;
    water = mix(water, vec3(1.0), clamp(foam, 0.0, 1.0));
    float cover = wet * (1.0 - clear) * (uIn < 0.5 && uAlone < 0.5 ? 0.0 : 1.0);
    vec4 below = uIn > 0.5 ? s * wet : texture(T, uv) * (1.0 - wet);
    o = mix(below, vec4(clamp(water, 0.0, 1.0), 1.0), cover * mix(0.93, 0.7, clamp(back, 0.0, 1.0)));
  }` },
  signal: { body: `void main() {
    float f = floor(p * 14.0), k = sin(PI * p);
    vec2 cell = floor(uv * vec2(12.0, 9.0)); float row = floor(uv.y * 24.0);
    float flip = step(hash(cell) * 0.8 + 0.1, p + (hash(cell + f) - 0.5) * 0.25 * k);
    if (p >= 1.0) flip = 1.0;
    if (p <= 0.0) flip = 0.0;
    vec2 q = uv + vec2(step(0.7, hash(vec2(row, f))) * (hash(vec2(row, f + 3.0)) - 0.5) * 0.3 * k, 0.0);
    float d = 0.02 * k;
    vec4 r = texture(T, mirrored(q + vec2(d, 0))), g = texture(T, mirrored(q)), b = texture(T, mirrored(q - vec2(d, 0)));
    float m = uIn > 0.5 ? flip : 1.0 - flip;
    o = vec4(min(vec3(r.r, g.g, b.b), vec3(1.0)), max(g.a, max(r.a, b.a))) * m;
  }` },
};
