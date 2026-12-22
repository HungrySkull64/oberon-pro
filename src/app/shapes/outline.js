'use strict';
// The outlines of shapes, as sums (test/shapes.test.js). No page elements here;
// paint.js draws them.

// n places round a circle, the first at the top. `radius` gives each one's distance.
function around(n, radius = () => 1) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2;
    return [Math.cos(a) * radius(i), Math.sin(a) * radius(i)];
  });
}

function heartPoints() {
  return Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * 2 * Math.PI;
    const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
    return [16 * Math.sin(a) ** 3, -y];
  });
}

// The corners of every shape but the oval, at any size.
const SHAPE_CORNERS = {
  box: () => [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  triangle: () => [
    [1, 0],
    [2, 1],
    [0, 1],
  ],
  diamond: () => around(4),
  sides: ({ sides }) => around(sides),
  star: ({ points, depth }) => around(points * 2, (i) => (i % 2 ? 1 - depth / 100 : 1)),
  heart: heartPoints,
  arrow: () => [
    [0, 0.3],
    [0.55, 0.3],
    [0.55, 0],
    [1, 0.5],
    [0.55, 1],
    [0.55, 0.7],
    [0, 0.7],
  ],
  speech: () => [
    [0, 0],
    [1, 0],
    [1, 0.76],
    [0.42, 0.76],
    [0.2, 1],
    [0.2, 0.76],
    [0, 0.76],
  ],
};

// The corners stretched to fill a box w by h around the middle.
function shapePoints(params, w, h) {
  const at = SHAPE_CORNERS[params.shape](params);
  const fit = (values, size) => {
    const low = Math.min(...values);
    const k = size / (Math.max(...values) - low);
    return values.map((v) => (v - low) * k - size / 2);
  };
  const xs = fit(
    at.map((p) => p[0]),
    w,
  );
  const ys = fit(
    at.map((p) => p[1]),
    h,
  );
  return at.map((_, i) => [xs[i], ys[i]]);
}

// How round each corner can be, as the radius of the arc that fits in it. At 100%
// the arcs of two corners meet halfway along the shorter side between them.
function cornerRadii(points, round) {
  const n = points.length;
  return points.map((p, i) => {
    const [a, b] = [points[(i + n - 1) % n], points[(i + 1) % n]].map((q) => [q[0] - p[0], q[1] - p[1]]);
    const [la, lb] = [Math.hypot(...a), Math.hypot(...b)];
    if (!la || !lb) return 0;
    const cos = Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (la * lb)));
    return ((round / 100) * Math.min(la, lb) * Math.tan(Math.acos(cos) / 2)) / 2;
  });
}
