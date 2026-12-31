'use strict';
// Moments where the finished mix goes over full, so that its top is cut off and it
// crackles: finding them, and turning down just those moments of the clips that were
// touched up. The limit is the loudness meter's (TOO_LOUD). It goes by the mix, as
// several microphones can be fine by themselves and too loud together. No page elements
// here (test/too-loud.test.js). Times are seconds of the timeline.

const LOUD_BLOCK = 0.05; // seconds looked at together
const LOUD_ROOM = 1; // dB left below full
const LOUD_APART = 1; // seconds between two moments that are told apart
const LOUD_ROUNDS = 4; // times it listens: effects on a track can answer to a change
const LOUD_LEAD = 3; // seconds heard before a moment, for effects to settle
const FIRST_SHARE = 0.8; // of the time goes into listening to all of it
const DIP_DOWN = 60; // dB a second it goes down before one, and
const DIP_UP = 20; // back up after it: slowly enough not to be noticed

// What is too loud from `from` (seconds) on, in stereo sound handed to hear() piece by
// piece: a Map from the number of each LOUD_BLOCK, counted from 0, to its dB over full.
function loudFinder(from) {
  const size = Math.round(LOUD_BLOCK * AUDIO_RATE) * 2;
  const over = new Map();
  let number = Math.round(from / LOUD_BLOCK);
  let [most, count] = [0, 0];
  const end = () => {
    if (levelDb(most) > TOO_LOUD) over.set(number, levelDb(most));
    [most, count] = [0, 0];
    number++;
  };
  return {
    over,
    hear(s) {
      for (let i = 0; i < s.length; i++) {
        most = Math.max(most, Math.abs(s[i]));
        if (++count === size) end();
      }
    },
    end,
  };
}

// Those blocks as moments: [{ from, to, db }], in order.
function loudMoments(over) {
  const out = [];
  for (const [n, db] of [...over].sort((a, b) => a[0] - b[0])) {
    const [from, to] = [n * LOUD_BLOCK, (n + 1) * LOUD_BLOCK];
    const last = out.at(-1);
    if (last && from - last.to < LOUD_APART) Object.assign(last, { to, db: Math.max(last.db, db) });
    else out.push({ from, to, db });
  }
  return out;
}

// ---------- Turning them down ----------

// The line of a dip as [[time, dB], …], dB from 0 down: at least as low as `needs` asks (a Map
// from blocks to dB), sliding there and back.
function dipLine(needs) {
  const holds = shownHolds(
    [...needs].sort((a, b) => a[0] - b[0]).map(([n, db]) => ({ from: n * LOUD_BLOCK, to: (n + 1) * LOUD_BLOCK, db })),
  );
  return holds.flatMap(({ from, to, db }, i) => {
    const [before, after] = [holds[i - 1], holds[i + 1]];
    const line = [
      [from, -db],
      [to, -db],
    ];
    if (!before || backBetween(before, holds[i])) line.unshift([from - db / DIP_DOWN, 0]);
    if (!after || backBetween(holds[i], after)) line.push([to + db / DIP_UP, 0]);
    else {
      // On its way back up it meets the way down to the next one.
      const meet = (db - after.db + DIP_UP * to + DIP_DOWN * after.from) / (DIP_UP + DIP_DOWN);
      if (meet > to + 1e-6 && meet < after.from - 1e-6) line.push([meet, DIP_UP * (meet - to) - db]);
    }
    return line;
  });
}

// Without what lies under the slides of those before and after it.
function shownHolds(holds) {
  const on = [];
  for (const h of holds) {
    const last = on.at(-1);
    const from = last ? Math.max(h.from, last.to + (last.db - h.db) / DIP_UP) : h.from;
    if (from < h.to) on.push({ ...h, from });
  }
  const out = [];
  for (const h of on.reverse()) {
    const next = out[0];
    const to = next ? Math.min(h.to, next.from - (next.db - h.db) / DIP_DOWN) : h.to;
    if (to > h.from) out.unshift({ ...h, to });
  }
  return out;
}

// Is it back at full between these two?
const backBetween = (a, b) => a.to + a.db / DIP_UP <= b.from - b.db / DIP_DOWN;

// How far the line is down at time t, in dB from 0 down.
function dipAt(line, t) {
  const i = line.findIndex((p) => p[0] > t);
  if (i <= 0) return 0;
  const [[t0, a], [t1, b]] = [line[i - 1], line[i]];
  return a + ((b - a) * (t - t0)) / (t1 - t0);
}

// How many dB block n is down already.
const dipIn = (line, n) => -Math.min(dipAt(line, n * LOUD_BLOCK), dipAt(line, (n + 1) * LOUD_BLOCK));

// Clip c's effects with the dip after all others: one that evens out the voice would
// undo a dip before it.
function dipped(c, effects, line) {
  const [from, to] = [c.start, clipEnd(c)];
  const inside = line.filter(([t]) => t > from && t < to);
  const points = [[from, dipAt(line, from)], ...inside, [to, dipAt(line, to)]];
  if (points.every(([, db]) => db > -0.01)) return effects;
  const e = makeEffect('volume');
  const keys = points.map(([t, v]) => ({ t: mediaTime(c, t), v, ease: 'linear' }));
  return withKeys([...effects, e], e.id, 'level', keys);
}

// ---------- Listening and doing it ----------

// What is too loud from one time to another. job: { stopped, progress(0..1) }.
async function listenForLoud([from, to], lead, job) {
  const begin = Math.max(0, Math.floor((from - lead) / LOUD_BLOCK)) * LOUD_BLOCK;
  const finder = loudFinder(begin);
  await readMix(begin, Math.ceil((to - begin) * AUDIO_RATE), job, finder.hear);
  finder.end();
  for (const n of finder.over.keys()) if ((n + 1) * LOUD_BLOCK <= from) finder.over.delete(n);
  return finder.over;
}

// The same job, telling its progress another way.
const jobPart = (job, progress) => ({
  get stopped() {
    return job.stopped;
  },
  progress,
});
const nothingToTell = () => {};

// Only around the moments that were turned down.
async function listenAgain(moments, [from, to], job) {
  const over = new Map();
  for (const [i, m] of moments.entries()) {
    const near = [Math.max(from, m.from - LOUD_APART / 2), Math.min(to, m.to + LOUD_APART / 2)];
    const found = await listenForLoud(near, LOUD_LEAD, jobPart(job, nothingToTell));
    for (const [n, db] of found) over.set(n, db);
    job.progress((i + 1) / moments.length);
  }
  return over;
}

const isNear = (n, m) => (n + 1) * LOUD_BLOCK > m.from - LOUD_APART / 2 && n * LOUD_BLOCK < m.to + LOUD_APART / 2;

// Turns down what is too loud in [from, to) of the edit, on these clips only. Gives the
// moments: [{ from, to, db, left }], db over full, and `left` if something else is too loud
// there: then these clips stay as they were. Stopping it leaves all as it was.
async function tameLoud(span, clips, job) {
  const before = clips.filter((c) => takesEffects(c, 'audio') && !c.disabled).map((c) => [c, c.effects]);
  const needs = new Map(); // block -> dB it has to go down
  let line = [];
  const dip = () => {
    line = dipLine(needs);
    for (const [c, effects] of before) c.effects = dipped(c, effects, line);
  };
  try {
    let over = await listenForLoud(
      span,
      0,
      jobPart(job, (x) => job.progress(x * FIRST_SHARE)),
    );
    const moments = loudMoments(over);
    const again = jobPart(job, (x) => job.progress(FIRST_SHARE + x * (1 - FIRST_SHARE)));
    for (let round = 1; round < LOUD_ROUNDS && over.size; round++) {
      for (const [n, db] of over) needs.set(n, db + LOUD_ROOM + dipIn(line, n));
      dip();
      over = await listenAgain(moments, span, again);
    }
    if (job.stopped) throw new ExportStopped();
    for (const m of moments) m.left = [...over.keys()].some((n) => isNear(n, m));
    for (const m of moments.filter((x) => x.left)) for (const n of needs.keys()) if (isNear(n, m)) needs.delete(n);
    dip();
    return moments;
  } catch (e) {
    for (const [c, effects] of before) c.effects = effects;
    throw e;
  }
}
