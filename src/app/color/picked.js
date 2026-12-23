'use strict';
// Picked Color: which colors are meant, worked out from pixels someone pointed at. A
// range is a hue with some width, and how strong and how bright a color may be. No page
// elements here (test/picked.test.js); the effect is in fx/effects/secondary.js, and
// sampler.js is the mouse on the picture.

// Hue in degrees, strength and light in percent, as the shader works them out.
function colorParts(r, g, b) {
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  const w = hi - lo;
  let hue = 0;
  if (w) hue = hi === r ? (g - b) / w : hi === g ? 2 + (b - r) / w : 4 + (r - g) / w;
  return {
    hue: (hue * 60 + 360) % 360,
    strength: (100 * w) / Math.max(hi, 10),
    light: (100 * (0.2126 * r + 0.7152 * g + 0.0722 * b)) / 255,
    sure: w / 255,
  };
}

const hueGap = (a, b) => ((a - b + 540) % 360) - 180; // the short way round
const PICK_LEFT_OUT = 0.05; // of the pixels, at either end: specks and edges
const PICK_ROOM = { hue: 10, strength: 14, light: 16 }; // added around what was pointed at
const GREY_BELOW = 0.05; // hues of colors this faint mean nothing

const atShare = (sorted, share) => sorted[Math.round((sorted.length - 1) * share)];

function spanOf(values, room) {
  const sorted = [...values].sort((a, b) => a - b);
  return [
    Math.max(0, Math.round(atShare(sorted, PICK_LEFT_OUT) - room)),
    Math.min(100, Math.round(atShare(sorted, 1 - PICK_LEFT_OUT) + room)),
  ];
}

// The settings that pick these pixels, [[r, g, b], …] each 0 to 255.
function pickedRange(pixels) {
  const parts = pixels.map((p) => colorParts(...p));
  const [satLo, satHi] = spanOf(
    parts.map((p) => p.strength),
    PICK_ROOM.strength,
  );
  const [lightLo, lightHi] = spanOf(
    parts.map((p) => p.light),
    PICK_ROOM.light,
  );
  const range = { satLo, satHi, lightLo, lightHi };
  const colored = parts.filter((p) => p.sure >= GREY_BELOW);
  if (colored.length < parts.length / 2) return { ...range, hue: 0, hueW: 360 };
  const toward = (f) => colored.reduce((sum, p) => sum + p.sure * f((p.hue * Math.PI) / 180), 0);
  const middle = ((Math.atan2(toward(Math.sin), toward(Math.cos)) * 180) / Math.PI + 360) % 360;
  const gaps = colored.map((p) => Math.abs(hueGap(p.hue, middle))).sort((a, b) => a - b);
  const wide = 2 * (atShare(gaps, 1 - PICK_LEFT_OUT) + PICK_ROOM.hue);
  return { ...range, hue: Math.round(middle) % 360, hueW: Math.min(360, Math.round(wide)) };
}
