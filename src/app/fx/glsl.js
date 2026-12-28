'use strict';
// What every picture shader shares. Picture effects and transitions are written
// in GLSL as one or more passes over the picture. In every pass:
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
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33);
return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec2 turn(vec2 v, float deg) { float a = radians(deg), c = cos(a), s = sin(a);
return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
vec3 spun(vec3 c, float deg) { // turns a color's hue around the grey axis
  float a = radians(deg);
  vec3 g = vec3(0.57735);
  return c * cos(a) + cross(g, c) * sin(a) + g * dot(g, c) * (1.0 - cos(a));
}
float saturationOf(vec3 c) { return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b); }
float hueOf(vec3 c) { // 0..1 around the colors, from red
  float hi = max(max(c.r, c.g), c.b), w = max(saturationOf(c), 1e-4);
  float h = hi == c.r ? (c.g - c.b) / w : hi == c.g ? 2.0 + (c.b - c.r) / w : 4.0 + (c.r - c.g) / w;
  return fract(h / 6.0 + 1.0);
}
vec3 tintOf(vec3 c) { return c / max(c.r + c.g + c.b, 1e-3); } // the color without its brightness
vec2 chroma(vec3 c) { return vec2(dot(c, vec3(-0.169, -0.331, 0.5)), dot(c, vec3(0.5, -0.419, -0.081))); }
vec3 screened(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - b); }
`;

// Opens the shaders of effects that have a table (catalog.js): three-dimensional, with
// uTable entries each way, looked up smoothly with 0..1 from its first to its last.
const TABLE_HEAD = `uniform highp sampler3D L;
uniform vec3 uTable;
vec4 tableAt(vec3 at) { return texture(L, (clamp(at, 0.0, 1.0) * (uTable - 1.0) + 0.5) / uTable); }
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

// A pass that ends on a canvas which would keep colors below 0 and above 1 (gpu.js).
const keptInRange = (body) => `
#define main drawn
${body}
#undef main
void main() { drawn(); o = clamp(o, 0.0, 1.0); }`;

// Runs after an effect that is softened or kept to an area: mixes what the effect
// made (T) with the picture it was given (O). Its values are AREA_PARAMS. A drawn area comes as
// a picture of it, M (areas/mask.js), and is the whole picture until something is drawn.
const AREA_PASS = {
  body: `
uniform float u_mix, u_area, u_areaX, u_areaY, u_areaW, u_areaH, u_areaTurn, u_areaSoft, u_areaFlip, uMask;
uniform sampler2D M;
void main() {
  vec2 d = turn((uv - vec2(u_areaX, u_areaY) / 100.0) * uRes, -u_areaTurn), size = vec2(u_areaW, u_areaH) / 200.0
    * uRes;
  float soft = max(u_areaSoft / 100.0, 0.002), m = 1.0;
  if (u_area == 1.0) m = 1.0 - smoothstep(1.0 - soft, 1.0, length(d / size));
  if (u_area == 2.0) m = (1.0 - smoothstep(1.0 - soft, 1.0, abs(d.x) / size.x))
    * (1.0 - smoothstep(1.0 - soft, 1.0, abs(d.y) / size.y));
  if (u_area == 3.0) m = smoothstep(-soft * 0.5, soft * 0.5, d.x / uRes.x);
  if (u_area == 4.0 && uMask == 1.0) m = texture(M, uv).r;
  if (u_areaFlip == 1.0 && (u_area != 4.0 || uMask == 1.0)) m = 1.0 - m;
  o = mix(texture(O, uv), texture(T, uv), m * u_mix / 100.0);
}`,
};
