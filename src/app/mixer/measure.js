'use strict';
// Measuring how loud the whole edit is, by mixing it from start to end as the export
// does, and bringing it to where it should be.

// { powers, whole, range, peak }: see loudness.js; the last three in LUFS, LU and dB.
// same(): whether the edit still is what was measured (strip-levels.js).
// `job`: { stopped, progress(0..1) }.
async function measureMix(job) {
  const ears = newLoudness();
  const top = newPeak();
  const powers = [];
  const same = sameEdit();
  await readMix(0, Math.ceil(tlDuration() * AUDIO_RATE), job, (s) => {
    hearLoudness(ears, s, (p) => powers.push(p));
    hearPeak(top, s);
  });
  return {
    same,
    powers,
    whole: wholeLoudness(powers),
    range: loudnessRange(powers),
    peak: 20 * Math.log10(top.most + 1e-9),
  };
}

const LIMITER_ROOM = 0.3; // dB kept below the goal's peak, for what lies between samples
const tenth = (db) => Math.round(db * 10) / 10;
const FIX_ROUNDS = 4; // a limiter takes some loudness away, so look again

// The strip of the whole mix as it should be: its fader and effects now, and what was
// measured with them, against a goal. A limiter is only added if the peaks need one.
function mixBroughtTo(goal, { volume, effects }, m) {
  const limiter = effects.findLast((e) => e.on && e.type === 'limiter');
  const more = goal.lufs - m.whole;
  if (!limiter && m.peak + more <= goal.peak) return { volume: volume + more, effects };
  // What the limiter and the fader do together. The limiter can't turn down.
  const total = (limiter?.params.boost || 0) + volume + more;
  const over = limiter ? (m.peak > goal.peak ? m.peak - goal.peak + 0.1 : 0) : 0;
  const top = limiter && total >= 0 ? limiter.params.top - volume : goal.peak - LIMITER_ROOM - Math.min(0, total);
  const params = { boost: tenth(Math.max(0, total)), top: tenth(Math.min(0, top) - over) };
  return {
    volume: tenth(Math.min(0, total)),
    effects: limiter
      ? effects.map((e) => (e === limiter ? { ...e, params: { ...e.params, ...params } } : e))
      : [...effects, makeEffect('limiter', params)],
  };
}
const isRight = (goal, m, near = 0.2) => Math.abs(m.whole - goal.lufs) <= near && m.peak <= goal.peak + 0.05;

// Brings the edit to the goal as one undo step, and gives the last measurement.
async function bringMixTo(goal, m, job) {
  commit();
  const same = sameEdit();
  for (let round = 0; round < FIX_ROUNDS && !isRight(goal, m) && same(); round++) {
    const next = mixBroughtTo(goal, project, m);
    project.volume = within(tenth(next.volume), VOLUME_RANGE);
    project.effects = next.effects;
    m = await measureMix(job);
  }
  return m;
}
