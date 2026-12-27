'use strict';
// Spot Repair: single noises, each a box of time and pitch, taken out of a sound or
// blended with what is around them. No page elements here (test/sound-spots.test.js).
// A spot is [from, to, low, high, less]: seconds of the media, Hz, and how many dB
// quieter; without `less` it is mended: brought down to what lies just above and below it.

const isSpot = (x) =>
  Array.isArray(x) && x.length >= 4 && x.every((v) => v === null || Number.isFinite(v)) && x[1] > x[0];
const readSpots = (list) => (Array.isArray(list) ? list.filter(isSpot) : []);

// As the engine wants them (engine/core/src/sound/spots.rs): five numbers each.
const spotNumbers = (list) =>
  Float64Array.from(readSpots(list).flatMap(([a, b, low, high, less]) => [a, b, low, high, less ?? NaN]));

// ---------- Changing the list ----------

const touchesSpot = ([a, b, low, high], x) => a < x[1] && b > x[0] && low < x[3] && high > x[2];
const sameSpot = (x, y) => [0, 1, 2, 3].every((i) => Math.abs(x[i] - y[i]) < 1e-3);
const spotsOf = (effects) => readSpots(effects.find((e) => e.type === 'spots')?.params.spots);

// `spot` added to these effects, or in place of the same box. The repair comes first, so
// that it hears the recording as the Sound panel shows it.
function withSpot(effects, spot) {
  const e = effects.find((x) => x.type === 'spots');
  if (!e) return [makeEffect('spots', { spots: [spot] }), ...effects];
  const spots = [...spotsOf(effects).filter((x) => !sameSpot(x, spot)), spot];
  return effects.map((x) => (x === e ? { ...e, on: true, params: { ...e.params, spots } } : x));
}

// Without the spots that box touches; without any left, the effect goes too.
function withoutSpots(effects, box) {
  const left = spotsOf(effects).filter((x) => !touchesSpot(x, box));
  const e = effects.find((x) => x.type === 'spots');
  if (!left.length) return effects.filter((x) => x !== e);
  return effects.map((x) => (x === e ? { ...e, params: { ...e.params, spots: left } } : x));
}
