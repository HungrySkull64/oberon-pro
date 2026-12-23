'use strict';
// Log footage turned back into light (src/app/color/camera-log.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const { CAMERA_LOGS, GAMUTS, cameraTable } = load('color/camera-log.js', ['CAMERA_LOGS', 'GAMUTS', 'cameraTable']);
const close = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`);

// The light at recorded values 0.05, 0.1, 0.2, 0.41, 0.5, 0.7 and 1, worked out with
// Colour, a program made to check such formulas (colour-science.org).
const LIGHT = {
  slog3: [-0.00647, 0.00108, 0.01851, 0.17905, 0.41526, 2.56672, 38.42093],
  clog3: [-0.03779, -0.01145, 0.03764, 0.30444, 0.58078, 2.18543, 14.6683],
  clog2: [-0.00522, 0.00073, 0.01838, 0.20257, 0.49208, 3.37575, 59.2345],
  vlog: [-0.01339, -0.00446, 0.01372, 0.15751, 0.38335, 2.63053, 46.08553],
  flog: [-0.00491, 0.00082, 0.01781, 0.12469, 0.24153, 0.96661, 7.28132],
  flog2: [-0.00487, 0.00081, 0.02023, 0.21741, 0.52156, 3.47413, 58.25087],
  nlog: [-0.00701, -0.0036, 0.02369, 0.26118, 0.48838, 1.91044, 14.78086],
  dlog: [-0.00712, 0.00118, 0.02118, 0.20025, 0.46253, 2.83687, 41.99939],
  apple: [-0.02389, -0.01042, 0.00862, 0.09091, 0.19891, 1.04558, 12],
  logc3: [-0.00798, 0.00134, 0.02256, 0.21666, 0.51338, 3.35899, 55.07958],
  logc4: [-0.01055, 0.00227, 0.06153, 0.8242, 2.20496, 18.9464, 469.8],
};

test('each camera’s log gives the light its maker says', () => {
  for (const { id, light } of CAMERA_LOGS) {
    const right = LIGHT[id] || LIGHT.slog3; // the same curve with other colors
    [0.05, 0.1, 0.2, 0.41, 0.5, 0.7, 1].forEach((x, i) =>
      close(light(x), right[i], 2e-5 + Math.abs(right[i]) * 1e-4, `${id} at ${x}`),
    );
  }
});

test('brighter is always brighter, and grey stays grey', () => {
  for (const { id, light, gamut } of CAMERA_LOGS) {
    for (let x = 0.02; x <= 1; x += 0.01) assert.ok(light(x) >= light(x - 0.01), `${id} at ${x}`);
    const g = GAMUTS[gamut];
    for (const row of [0, 3, 6]) close(g[row] + g[row + 1] + g[row + 2], 1, 5e-4, gamut);
  }
});

test('mid grey lands where it should for either kind of level', () => {
  // S-Log3 keeps it at 420 of 1023. In a file with video levels, that is decoded to
  // (420 - 64) / 876.
  const at = (table, x) => {
    const data = table.data();
    const place = x * (table.size[0] - 1);
    const [a, b] = [Math.floor(place), Math.ceil(place)].map((i) => data[i * 4]);
    return a + (b - a) * (place % 1);
  };
  const full = cameraTable({ camera: 'slog3', levels: 'full' });
  const video = cameraTable({ camera: 'slog3', levels: 'video' });
  assert.notStrictEqual(full.id, video.id);
  close(at(full, 420 / 1023), 0.18, 1e-4, 'full');
  close(at(video, (420 - 64) / 876), 0.18, 1e-4, 'video');
  // Apple's is measured from black, so the levels make no difference.
  assert.strictEqual(
    cameraTable({ camera: 'apple', levels: 'full' }).id,
    cameraTable({ camera: 'apple', levels: 'video' }).id,
  );
  assert.deepStrictEqual(plain(full.values.uRed), [1.62695, -0.54014, -0.08681]);
});
