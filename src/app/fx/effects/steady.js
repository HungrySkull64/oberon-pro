'use strict';
// Steady: takes the shaking of the camera out of a video. How the camera moved is found by
// the engine (steady/looking.js), and the sums are in steady/smooth.js.
// How these are written: catalog.js.

const STEADY_EFFECT = {
  type: 'steady',
  kind: 'video',
  group: 'Frame',
  name: 'Steady',
  about: 'Take the shaking out of a video that was filmed by hand',
  words: 'shaky shake stabilize stabilise stabilizer smooth handheld phone wobble tripod gimbal still',
  single: true,
  early: true,
  whole: true,
  steadies: true,
  needsVideo: true,
  face: 'steady',
  demo: { motion: 'sample', strength: 0 },
  setUp: () => lookForShake(),
  params: [
    { key: 'motion', label: 'Shake', type: 'motion', v: null, keep: true, onFace: true },
    pick('how', 'Camera', 'smooth', [
      ['smooth', 'Moves smoothly'],
      ['still', 'Holds still'],
    ]),
    num('strength', 'Steadiness', 60, [0, 100], '%', { step: 1, shown: (now) => now.how === 'smooth' }),
    num('most', 'Zoom in at most', 15, [0, 50], '%', { step: 1 }),
  ],
  passes: [
    {
      // Sharper than the graphics card's own way to read between pixels, or steadied video
      // would look softer than the rest.
      body: `uniform vec2 uShift, uPart;
      uniform float uTurned, uZoom, uShape;
      vec4 weights(float f) {
        return vec4(f * (-0.5 + f * (1.0 - 0.5 * f)), 1.0 + f * f * (-2.5 + 1.5 * f),
          f * (0.5 + f * (2.0 - 1.5 * f)), f * f * (-0.5 + 0.5 * f));
      }
      void main() {
        vec2 on = (uv - 0.5) / uPart, wide = vec2(uShape, 1.0);
        if (uZoom == 1.0 && uTurned == 0.0 && uShift == vec2(0.0)) { o = texture(T, uv); return; }
        if (max(abs(on.x), abs(on.y)) > 0.5) { o = vec4(0.0); return; }
        vec2 p = on * wide - uShift;
        float c = cos(uTurned), s = sin(uTurned);
        p = vec2(c * p.x + s * p.y, c * p.y - s * p.x) / uZoom / wide;
        vec2 at = (0.5 + p * uPart) * uRes - 0.5, from = floor(at);
        vec2 low = ceil((0.5 - 0.5 * uPart) * uRes), high = floor((0.5 + 0.5 * uPart) * uRes) - 1.0;
        vec4 x = weights(at.x - from.x), y = weights(at.y - from.y);
        vec4 sum = vec4(0.0);
        for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++)
          sum += x[i] * y[j] * texelFetch(T, ivec2(clamp(from + vec2(i - 1, j - 1), low, high)), 0);
        o = clamp(sum, 0.0, 1.0);
        o.rgb = min(o.rgb, o.a);
      }`,
    },
  ],
};
