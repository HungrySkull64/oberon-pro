'use strict';
// Changing the volume of one part of a sound: louder, silent, or fading. It is
// all kept as keyframes on the clip's Volume effect, so it shows in Adjust, can be
// changed there, and is saved and exported like any other. No page elements here
// (test/volume-line.test.js). Times are seconds in the media.

const SILENT = -60; // dB, as low as Volume goes
const VOLUME_EDGE = 0.005; // seconds a change takes, so it doesn't click

const volumeOf = (effects) => effects.find((e) => e.type === 'volume');

// The volume in dB at media time t.
function volumeAt(effects, t) {
  const e = volumeOf(effects);
  return e && e.on ? valueAt(e, effectParam('volume', 'level'), t) : 0;
}

// The effects with a volume line in place of [a, b): `inside` is a list of
// [time, dB]. Everything outside stays as loud as it was.
function withVolumePart(effects, a, b, inside) {
  const before = volumeAt(effects, a - VOLUME_EDGE);
  const after = volumeAt(effects, b + VOLUME_EDGE);
  let e = volumeOf(effects);
  if (!e) {
    e = makeEffect('volume');
    effects = [e, ...effects];
  } else if (!e.on) effects = effects.map((x) => (x === e ? { ...x, on: true, params: { ...x.params, level: 0 } } : x));
  const outside = keysOf(volumeOf(effects), 'level').filter((k) => k.t < a - VOLUME_EDGE || k.t > b + VOLUME_EDGE);
  const key = ([t, v]) => ({ t, v: Math.max(SILENT, Math.min(15, v)), ease: 'linear' });
  const line = [[a - VOLUME_EDGE, before], ...inside, [b + VOLUME_EDGE, after]].map(key);
  return withKeys(effects, e.id, 'level', [...outside, ...line]);
}

// [a, b) louder (or quieter) by `db`, keeping any moves already in it.
function louderPart(effects, a, b, db) {
  const e = volumeOf(effects);
  const within = e && e.on ? keysOf(e, 'level').filter((k) => k.t > a && k.t < b) : [];
  const line = [[a, volumeAt(effects, a)], ...within.map((k) => [k.t, k.v]), [b, volumeAt(effects, b)]];
  return withVolumePart(
    effects,
    a,
    b,
    line.map(([t, v]) => [t, v + db]),
  );
}

const silentPart = (effects, a, b) =>
  withVolumePart(effects, a, b, [
    [a, SILENT],
    [b, SILENT],
  ]);

// Fades over [a, b): in from silence, or out to it, evenly to the ear.
function fadedPart(effects, a, b, way) {
  const full = volumeAt(effects, way === 'in' ? b : a);
  const line = [0, 0.05, 0.12, 0.25, 0.4, 0.6, 0.8, 1].map((x) => {
    const loud = Math.sin((x * Math.PI) / 2);
    const db = loud > 0 ? Math.max(SILENT, full + 20 * Math.log10(loud)) : SILENT;
    return [way === 'in' ? a + x * (b - a) : b - x * (b - a), db];
  });
  return withVolumePart(
    effects,
    a,
    b,
    line.sort((p, q) => p[0] - q[0]),
  );
}

// The loudest point (0..1) of [a, b) as heard with the volume line.
function loudestIn(peaks, perSecond, a, b, effects = []) {
  let most = 0;
  const last = Math.min(peaks.length, Math.ceil(b * perSecond));
  for (let i = Math.max(0, Math.floor(a * perSecond)); i < last; i++)
    if (peaks[i] > 0.001) most = Math.max(most, peaks[i] * dbGain(volumeAt(effects, i / perSecond)));
  return most;
}

// ---------- Pauses ----------

// Quiet stretches of [a, b), in order, as [from, to]: where the sound
// stays below `db` for at least `least` seconds. `keep` seconds are left at each
// end, so words aren't clipped, except at the very start and end.
function findPauses(peaks, perSecond, a, b, { db = -38, least = 0.6, keep = 0.12 } = {}) {
  const quiet = Math.pow(10, db / 20) * loudestIn(peaks, perSecond, a, b);
  const out = [];
  let from = null;
  const end = Math.min(peaks.length, Math.floor(b * perSecond));
  const start = Math.max(0, Math.ceil(a * perSecond));
  for (let i = start; i <= end; i++) {
    if (i < end && peaks[i] <= quiet) {
      from ??= i;
      continue;
    }
    if (from !== null && (i - from) / perSecond >= least) {
      const [x, y] = [from === start ? a : from / perSecond + keep, i === end ? b : i / perSecond - keep];
      if (y > x) out.push([x, y]);
    }
    from = null;
  }
  return out;
}
