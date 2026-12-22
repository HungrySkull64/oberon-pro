'use strict';
// Setting the Color Wheels by sums: to balance a picture, or to make it feel like
// another. It tries settings on a few hundred of the picture's pixels, as the shader
// would, and keeps what brings them nearer. No page elements here
// (test/match.test.js); match.js gets the pictures.
//
// Pixels are [red, green, blue], 0 to 1.

const lightOf = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const unit = (v) => Math.max(0, Math.min(1, v));

// The Color Wheels' shader (fx/effects/grade.js) for one pixel; keep the two alike.
function wheelsColor(color, p) {
  const gain = Math.pow(2, (p.alL / 100) * 1.5);
  const power = Math.pow(2, (-p.mdL / 100) * 1.2);
  let c = color.map((v) => Math.pow(v * gain, power));
  const l = unit(lightOf(c));
  const [lo, hi] = [(1 - l) * (1 - l), l * l];
  const mid = 1 - lo - hi;
  const x = p.shX * lo + p.mdX * mid + p.hlX * hi;
  const y = p.shY * lo + p.mdY * mid + p.hlY * hi;
  const tint = [1.5748 * y, -0.1873 * x - 0.4681 * y, 1.8556 * x];
  c = c.map((v, ch) => v * (1 + (p.hlL / 100) * 0.32 * hi) + (p.shL / 100) * 0.3 * lo + tint[ch] * 0.0022);
  const grey = lightOf(c);
  return c.map((v) => unit(grey + (v - grey) * (1 + p.saturation / 100)));
}

// ---------- How a picture feels ----------

const FEEL_LIGHTS = [0.03, 0.2, 0.5, 0.8, 0.97]; // how bright the pixels this far up the ranks are
const FEEL_PARTS = 3; // the darkest, middle and brightest third have their own color

// Up to `most` pixels spread evenly over some pictures (each a list of 0..255 with
// alpha), leaving out what lies around them. Darkest first.
function pickPixels(pictures, most = 700) {
  const all = [];
  for (const px of pictures)
    for (let i = 0; i < px.length; i += 4)
      if (px[i + 3] > 127 && px[i] + px[i + 1] + px[i + 2] > 0)
        all.push([px[i] / 255, px[i + 1] / 255, px[i + 2] / 255]);
  const step = Math.max(1, all.length / most);
  const some = Array.from({ length: Math.min(most, all.length) }, (_, i) => all[Math.floor(i * step)]);
  return some.sort((a, b) => lightOf(a) - lightOf(b));
}

const colorOf = (c) => colorPlace(...c.map((v) => v * 255));

// { lights, colors: [[across, up], …], strong }. `pixels` stay in the order they had
// before any change, so the same ones are compared. `counts` says which give the color.
function pictureFeel(pixels, counts = () => true) {
  const n = pixels.length;
  const lights = FEEL_LIGHTS.map((part) => {
    const from = Math.max(0, Math.floor(part * n) - 8);
    const some = pixels.slice(from, from + 17);
    return some.reduce((sum, c) => sum + lightOf(c), 0) / some.length;
  });
  const sums = Array.from({ length: FEEL_PARTS }, () => [0, 0, 0]);
  let strong = 0;
  pixels.forEach((c, i) => {
    const place = colorOf(c);
    strong += Math.hypot(...place);
    if (!counts(i)) return;
    const sum = sums[Math.floor((i / n) * FEEL_PARTS)];
    sum[0] += place[0];
    sum[1] += place[1];
    sum[2]++;
  });
  return { lights, colors: sums.map(([x, y, many]) => [x / (many || 1), y / (many || 1)]), strong: strong / n };
}

function feelApart(a, b) {
  const far = (x, y, weight) => weight * (x - y) * (x - y);
  let sum = b.strong === undefined ? 0 : far(a.strong, b.strong, 2);
  a.lights.forEach((v, i) => (sum += far(v, b.lights[i], 1)));
  a.colors.forEach((c, i) => c.forEach((v, axis) => (sum += far(v, b.colors[i][axis], 6))));
  return sum;
}

// ---------- Finding the settings ----------

const FIT_KEYS = ['alL', 'mdL', 'shL', 'hlL', 'shX', 'shY', 'mdX', 'mdY', 'hlX', 'hlY', 'saturation'];
const FIT_CARE = 2e-7; // how much nearer a setting must bring it to be worth moving from 0

// The wheels' settings that bring `pixels` nearest to feeling like `target`.
function fitWheels(pixels, target, { counts, keys = FIT_KEYS } = {}) {
  const p = Object.fromEntries(FIT_KEYS.map((k) => [k, 0]));
  const score = () => {
    const care = keys.reduce((sum, k) => sum + p[k] * p[k], 0) * FIT_CARE;
    return (
      feelApart(
        pictureFeel(
          pixels.map((c) => wheelsColor(c, p)),
          counts,
        ),
        target,
      ) + care
    );
  };
  let best = score();
  for (const step of [32, 16, 8, 4, 2, 1])
    for (let round = 0; round < 4; round++) {
      const before = best;
      for (const k of keys) best = betterStep(p, k, step, best, score);
      if (before - best < before * 0.01) break;
    }
  return p;
}

function betterStep(p, k, step, best, score) {
  const was = p[k];
  for (const v of [was + step, was - step]) {
    if (Math.abs(v) > 100) continue;
    p[k] = v;
    const now = score();
    if (now < best) return now;
  }
  p[k] = was;
  return best;
}

// Like the other picture.
const matchWheels = (pixels, other) => fitWheels(pixels, pictureFeel(other));

const TINT_LEFT = 0.3;

// Greys made grey, and light from near black to near white. What is meant to be grey
// can only be guessed: the least colorful part of each third. Some of its tint stays,
// as a warm evening shouldn't turn cold.
function balanceWheels(pixels) {
  const n = pixels.length;
  const strength = pixels.map((c) => Math.hypot(...colorOf(c)));
  const limits = Array.from({ length: FEEL_PARTS }, (_, i) => {
    const part = strength.slice(Math.floor((i * n) / FEEL_PARTS), Math.floor(((i + 1) * n) / FEEL_PARTS));
    return part.sort((a, b) => a - b)[Math.floor(part.length * 0.35)];
  });
  const greys = (i) => strength[i] <= limits[Math.floor((i / n) * FEEL_PARTS)];
  const { lights, colors } = pictureFeel(pixels, greys);
  const [dark, , middle, , bright] = lights;
  const [low, high] = [Math.max(0.02, Math.min(dark, 0.06)), Math.max(bright, 0.9)];
  const wide = Math.max(0.05, bright - dark);
  const lit = lights.map((v) => low + ((v - dark) / wide) * (high - low));
  // A middle that is very dark or bright is brought some of the way.
  const nudge = (Math.max(0.32, Math.min(0.6, middle)) - lit[2]) * 0.6;
  const target = {
    lights: lit.map((v, i) => v + nudge * [0, 0.7, 1, 0.7, 0][i]),
    colors: colors.map((c) => c.map((v) => v * TINT_LEFT)),
  };
  return fitWheels(pixels, target, { counts: greys, keys: FIT_KEYS.filter((k) => k !== 'saturation') });
}
