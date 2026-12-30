'use strict';
// How a clip's sound looks at any size, worked out from what the engine read of it
// (engine/core/src/waveform.rs): `close` has many slices a second, for looking from nearby,
// and `wide` has `WIDE_SLICES` of them in one, for the whole edit at a glance.
// No page elements here (test/wave-shape.test.js).
const WIDE_SLICES = 20;
const FULL = 32768; // the loudest a sample can be

// How many slices a second to read. Fewer for long recordings, as all are kept in memory.
const slicesFor = (seconds) => (seconds <= 1800 ? 1000 : seconds <= 7200 ? 480 : 200);

// Mono sound has one side, all other sound a left and a right.
const isMono = (m) => /^(mono|1 channels?)\b/.test(m.info?.audio?.channels || '');

// `per` is slices a second and `size` how many numbers each side has in a slice.
const wholeWave = ({ close, wide }, mono, perSecond) => ({
  sides: mono ? 1 : 2,
  close: { data: close, per: perSecond, size: 2, full: FULL },
  wide: { data: wide, per: perSecond / WIDE_SLICES, size: 3, full: FULL },
});

// Until that is read, or for a placed sequence: how loud it is, the same up as down.
function roughWave(peaks, perSecond) {
  const rough = { data: peaks, per: perSecond, size: 1, full: 1 };
  return { sides: 1, close: rough, wide: rough };
}

// The lowest point, the highest and the loudness on the whole of one side, between slices a
// and b of a look. When that is less than a slice, it is somewhere on the way from one to the next.
function shapeBetween({ data, size, full }, sides, side, a, b, out) {
  const step = size * sides;
  const count = Math.floor(data.length / step);
  const get = (i, k) => (i >= 0 && i < count ? data[i * step + side * size + k] / full : 0);
  const low = size === 1 ? (i) => -get(i, 0) : (i) => get(i, 0);
  const high = size === 1 ? (i) => get(i, 0) : (i) => get(i, 1);
  if (b - a < 1) {
    const at = (a + b) / 2 - 0.5;
    const i = Math.floor(at);
    const between = (f) => f(i) + (f(i + 1) - f(i)) * (at - i);
    out[0] = between(low);
    out[1] = between(high);
    out[2] = size === 3 ? between((n) => get(n, 2)) : 0;
    return;
  }
  let [bottom, top, power] = [1, -1, 0];
  const [from, to] = [Math.floor(a), Math.floor(b)];
  for (let i = from; i < to; i++) {
    bottom = Math.min(bottom, low(i));
    top = Math.max(top, high(i));
    if (size === 3) power += get(i, 2) ** 2;
  }
  out[0] = bottom;
  out[1] = top;
  out[2] = Math.sqrt(power / (to - from));
}

// One side of a wave as columns: `times` are the moments in the media where they start, and
// where the last one ends. For each, three numbers: lowest, highest, loudness.
function waveColumns(wave, side, times) {
  const count = times.length - 1;
  const out = new Float32Array(count * 3);
  const one = [0, 0, 0];
  for (let i = 0; i < count; i++) {
    const [a, b] = times[i] <= times[i + 1] ? [times[i], times[i + 1]] : [times[i + 1], times[i]];
    const { close, wide } = wave;
    // From the wide look, unless a column would be too short to be exact with it.
    const look = (b - a) * wide.per >= 2 ? wide : close;
    shapeBetween(look, wave.sides, side, a * look.per, b * look.per, one);
    if (look !== wide) {
      const [low, high] = one;
      shapeBetween(wide, wave.sides, side, a * wide.per, b * wide.per, one);
      one[0] = low;
      one[1] = high;
    }
    out.set(one, i * 3);
  }
  return out;
}

// Both sides as one: as far as either goes.
function togetherColumns(all) {
  if (all.length === 1) return all[0];
  return all[0].map((v, i) => (i % 3 ? Math.max(v, all[1][i]) : Math.min(v, all[1][i])));
}
