'use strict';
// What the scopes show, worked out from a small copy of the picture: `px` is its red,
// green, blue and alpha, 0 to 255, row by row. No page elements here
// (test/color.test.js); scopes.js draws them.

const brightness = (px, i) => 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];

// How many pixels in each part of the picture's width have each value. `of` reads the
// value (0..255) of the pixel at i. Gives w x h counts, the brightest in the first row.
function waveCounts(px, width, w, h, of) {
  const out = new Uint32Array(w * h);
  const rows = px.length / 4 / width;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < width; x++) {
      const v = Math.min(h - 1, Math.floor((of(px, 4 * (y * width + x)) / 256) * h));
      out[(h - 1 - v) * w + Math.floor((x / width) * w)]++;
    }
  return out;
}

// Where a color lies on the Color scope: across is blue against yellow, up is red
// against cyan, each -0.5..0.5 for the strongest colors.
function colorPlace(r, g, b) {
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [(b - l) / 1.8556 / 255, (r - l) / 1.5748 / 255];
}

// Everyday pictures stay near the middle, so it is drawn larger; or not, to see the
// strongest colors, or more, to make a grey truly grey.
const COLOR_ZOOMS = [1.6, 4, 0.95];

// The six pure colors at three quarters of their strength, as on a test card.
const COLOR_TARGETS = Object.entries({
  R: [191, 0, 0],
  Y: [191, 191, 0],
  G: [0, 191, 0],
  C: [0, 191, 191],
  B: [0, 0, 191],
  M: [191, 0, 191],
}).map(([name, rgb]) => ({ name, at: colorPlace(...rgb) }));

// Counts of the picture's colors on a size x size square, `colorPlace` seen from above.
function colorCounts(px, size, zoom = COLOR_ZOOMS[0]) {
  const out = new Uint32Array(size * size);
  for (let i = 0; i < px.length; i += 4) {
    const [x, y] = colorPlace(px[i], px[i + 1], px[i + 2]).map((v) => Math.max(-0.499, Math.min(0.499, v * zoom)));
    out[Math.floor((0.5 - y) * size) * size + Math.floor((x + 0.5) * size)]++;
  }
  return out;
}

// How much of the picture has each value, 0..1 of the fullest, in 64 steps for red,
// green and blue. The very ends are left out of "fullest": black bars would dwarf the rest.
function spreadCounts(px) {
  const steps = 64;
  const out = [0, 1, 2].map(() => new Float32Array(steps));
  for (let i = 0; i < px.length; i += 4) for (const ch of [0, 1, 2]) out[ch][px[i + ch] >> 2]++;
  const most = Math.max(1, ...out.flatMap((s) => [...s.subarray(1, steps - 1)]));
  return out.map((s) => s.map((n) => Math.min(1, n / most)));
}

// Says in a few words whether brightness is lost at either end.
function lightVerdict(px) {
  let [black, white, brightest, darkest] = [0, 0, 0, 255];
  for (let i = 0; i < px.length; i += 4) {
    const l = brightness(px, i);
    if (l <= 1) black++;
    if (Math.min(px[i], px[i + 1], px[i + 2]) >= 254) white++;
    brightest = Math.max(brightest, l);
    darkest = Math.min(darkest, l);
  }
  const share = (n) => Math.round((400 * n) / px.length);
  if (brightest <= 1) return 'All black';
  if (share(white) >= 2) return `${share(white)}% is pure white, with no detail left`;
  if (share(black) >= 5) return `${share(black)}% is pure black, with no detail left`;
  if (brightest < 140) return 'Dark: nothing is bright';
  if (darkest > 70) return 'Washed out: nothing is dark';
  return 'Good: detail from dark to bright';
}

// The color at a place in the picture, 0..1 each way, in percent and in words.
function colorWords(px, width, [u, v]) {
  const height = px.length / 4 / width;
  const at = (x, n) => Math.max(0, Math.min(n - 1, Math.floor(x * n)));
  const i = 4 * (at(v, height) * width + at(u, width));
  const share = (x) => Math.round(x / 2.55);
  const [r, g, b] = [0, 1, 2].map((ch) => share(px[i + ch]));
  return `Red ${r} · Green ${g} · Blue ${b} · Light ${share(brightness(px, i))}%`;
}
