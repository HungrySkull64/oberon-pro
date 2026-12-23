'use strict';
// Spot Repair: single noises, each a box of time and pitch, taken out of a sound or
// blended with what is around them. No page elements here (test/sound-spots.test.js).
// A spot is [from, to, low, high, less]: seconds of the media, Hz, and how many dB
// quieter; without `less` it is mended: brought down to what lies just above and below it.

const SPOT_SOFT = 0.012; // seconds a spot takes to come and go
const isSpot = (x) =>
  Array.isArray(x) && x.length >= 4 && x.every((v) => v === null || Number.isFinite(v)) && x[1] > x[0];
const readSpots = (list) => (Array.isArray(list) ? list.filter(isSpot) : []);

// The sound at input sample n was heard at media time t + n * pace / FX_RATE.
function repairSpots(st, s, frames, { spots, strength, flip }, t, pace) {
  const list = readSpots(spots);
  spectrumRun(st, s, frames, (power, gain, n) => {
    gain.fill(1);
    const at = t + ((n + 1 - HALF) * pace) / FX_RATE; // the middle of the piece
    for (const spot of list) {
      const inside = Math.min(at - spot[0], spot[1] - at) / (SPOT_SOFT * 2) + 0.5;
      if (inside > 0) lessSpot(power, gain, spot, Math.min(1, inside) * strength);
    }
    if (flip) for (let k = 0; k <= HALF; k++) gain[k] = 1 - gain[k];
  });
}

const binOfPitch = (hz) => within(Math.round((hz * SPECTRUM) / FX_RATE), [0, HALF]);

// `much`: 0..1, how far the spot's own gain is followed.
function lessSpot(power, gain, [, , low, high, less = null], much) {
  const [a, b] = [binOfPitch(low), Math.max(binOfPitch(low) + 1, binOfPitch(high))];
  const flat = less === null ? null : Math.pow(dbGain(-less), much);
  const wide = Math.max(3, Math.min(40, b - a));
  const under = flat ?? quietest(power, a - wide, a - 1);
  const over = flat ?? quietest(power, b + 1, b + wide);
  for (let k = a; k <= Math.min(b, HALF); k++) {
    if (flat !== null) gain[k] = Math.min(gain[k], flat);
    else {
      const goal = mendedPower(under, over, (k - a) / (b - a));
      gain[k] = Math.min(gain[k], Math.pow(Math.min(1, Math.sqrt(goal / (power[k] + 1e-14))), much));
    }
  }
}

// The middle power of a stretch of pitches, so that a loud neighbour doesn't count.
function quietest(power, from, to) {
  const near = Array.from(power.subarray(Math.max(0, from), Math.max(0, Math.min(HALF, to) + 1)));
  return near.length ? near.sort((x, y) => x - y)[near.length >> 1] : null;
}
// Between the two, evenly in dB. A spot that reaches the end of hearing has one side only.
function mendedPower(under, over, along) {
  if (under === null && over === null) return 0;
  const [x, y] = [under ?? over, over ?? under];
  return Math.pow(x + 1e-14, 1 - along) * Math.pow(y + 1e-14, along);
}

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
