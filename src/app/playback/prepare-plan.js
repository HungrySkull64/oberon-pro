'use strict';
// Heavy parts of the edit are made ready ahead (prepare.js). This says what a part is,
// what its picture depends on, and which one to make next (test/prepare.test.js).
// No page elements here.

const PART_SECONDS = 2;
const PREPARED_MOST = 8 * 1024 ** 3; // bytes for all parts together

// ---------- Parts ----------

// The edit is divided into parts of as many frames each, counted from its start.
const partFrames = () => Math.max(1, Math.round(PART_SECONDS * project.fps));
const partAt = (t) => Math.floor((t * project.fps + 1e-6) / partFrames());
const editFrames = () => Math.max(0, Math.ceil(tlDuration() * project.fps - 1e-6));
const partCount = () => Math.ceil(editFrames() / partFrames());

// Part n: when it starts, and how many frames are in it.
function partSpan(n) {
  const first = n * partFrames();
  return { from: first / project.fps, frames: Math.max(0, Math.min(partFrames(), editFrames() - first)) };
}

// All parts, in the order they are wanted: from the playhead on, and then back from it.
function partOrder(count, at) {
  const here = Math.max(0, Math.min(count - 1, at));
  const on = Array.from({ length: Math.max(0, count - here) }, (_, i) => here + i);
  return [...on, ...Array.from({ length: here }, (_, i) => here - 1 - i)];
}

// ---------- What a part looks like ----------

// Two numbers that stand for a long text.
function shortText(text) {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x9e3779b1);
    b = Math.imul(b ^ code, 0x5f356495);
    a ^= b >>> 15;
    b ^= a >>> 13;
  }
  return `${(a >>> 0).toString(36)} ${(b >>> 0).toString(36)} ${text.length}`;
}

// Everything the picture of clip c depends on. `changed`: when files last changed, by path.
function clipSays(c, changed) {
  const { m, effects, ...rest } = c;
  const seen = (effects || []).filter((e) => EFFECT_BY_TYPE.get(e.type)?.kind !== 'audio');
  const media = isSequence(m) ? sequenceSays(m, changed) : [m.path, changed.get(m.path) || 0, m.info];
  return [rest, seen, m.kind, media];
}

const trackSays = (tracks) => tracks.filter((tr) => tr.kind === 'video').map((tr) => [tr.id, !!tr.hide]);

function sequenceSays(s, changed) {
  const { w, h, rate } = s.settings;
  return [s.id, w, h, rate, trackSays(s.tracks), clipsOf(s).map((c) => clipSays(c, changed))];
}

// The clips that have a say in how the edit looks between two times: what shows, and what
// text or shapes stick to.
function clipsWithSay(from, to) {
  // No clip reaches further into another than this. Looking for neighbours takes a while.
  const reach = tl.clips.reduce((most, c) => Math.max(most, c.tin || 0), 0);
  const shown = tl.clips
    .filter((c) => c.start - reach < to && clipEnd(c) + reach > from)
    .filter((c) => trackKind(c.track) === 'video' && !c.disabled && visibleFrom(c) < to && visibleTo(c) > from);
  const say = new Set(shown);
  for (const c of shown.filter(isMade)) {
    const { reel } = madeEffect(c).params;
    if (reel) for (const x of tl.clips) if (showsSubject(x, reel) && overlap(x, c)) say.add(x);
  }
  return tl.clips.filter((c) => say.has(c));
}

// The transitions of clip c that run between two times. The rest of them, and of the clip
// next to it, changes nothing there.
const transitionsSay = (c, from, to) =>
  ['tin', 'tout']
    .map((side) => transitionHolder(c, side))
    .filter((holder) => hasTransition(holder))
    .map((holder) => ({ holder, span: transitionSpan(holder) }))
    .filter(({ span }) => span.from < to && span.to > from)
    .map(({ holder: { clip, side }, span }) => [
      ...[side, span, joinsClips({ clip, side })],
      ...['Kind', 'Dir', 'Set', 'Pace'].map((field) => clip[side + field]),
    ]);

const isTransitionField = (key) => /^t(in|out)/.test(key);

// A motion (steady/motion.js) can be long, and is in every part of its clip.
const motionsSaid = new WeakMap();
function motionSays(motion) {
  if (!motionsSaid.has(motion)) motionsSaid.set(motion, shortText(motion.steps.join()));
  return motionsSaid.get(motion);
}

// A name for exactly how part n looks: the same name, the same pictures. `size`: of the
// picture; `effects`: whether they show; `changed`: see clipSays.
function partKey(n, { size, effects, changed }) {
  const { from, frames } = partSpan(n);
  const to = from + frames / project.fps;
  const says = [
    ...[n, frames, size, effects, project.w, project.h, project.rate, trackSays(TRACKS)],
    clipsWithSay(from, to).map((c) => [
      clipSays(Object.fromEntries(Object.entries(c).filter(([key]) => !isTransitionField(key))), changed),
      transitionsSay(c, from, to),
    ]),
  ];
  // Looks and outlines are only named by clips, and may arrive later than the clip.
  const shelved = (v) => (typeof v === 'string' && (lutShelf.has(v) || reelShelf.has(v)) ? `${v} is there` : v);
  return shortText(JSON.stringify(says, (_, v) => (isMotion(v) ? motionSays(v) : shelved(v))));
}

// ---------- Room ----------

// Which ready parts to delete so that they take no more than `most` bytes, for one that is
// `rank` places from the front in partOrder: [keys], or null if those there are wanted
// more. `ready`: [{ key, bytes, rank }], whose rank is Infinity once the edit has changed there.
function roomFor(rank, ready, most = PREPARED_MOST) {
  let bytes = ready.reduce((sum, p) => sum + p.bytes, 0);
  const drop = [];
  for (const p of [...ready].sort((a, b) => b.rank - a.rank)) {
    if (bytes < most) break;
    if (p.rank <= rank) return null;
    bytes -= p.bytes;
    drop.push(p.key);
  }
  return drop;
}

// Parts next to each other as stretches of time: [{ from, to }].
function readyStretches(numbers) {
  const out = [];
  for (const n of [...numbers].sort((a, b) => a - b)) {
    const { from, frames } = partSpan(n);
    const to = from + frames / project.fps;
    const last = out.at(-1);
    if (last && last.n === n - 1) Object.assign(last, { n, to });
    else out.push({ n, from, to });
  }
  return out.map(({ from, to }) => ({ from, to }));
}
