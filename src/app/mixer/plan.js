'use strict';
// What the engine's mixer is told about the edit (engine/core/src/mix/), in pages: the whole mix,
// its tracks, and the clips on them. Each of those is a stream with a number, whose pages are
// counted from where it begins. Every piece of the mix is ordered with just the pages it takes;
// effects that hear ahead take some earlier. No page elements here (test/mixer.test.js).
//
// A plan remembers which pages were sent:
//   { stream, from, sent, delay, given, strips }        the mix, from timeline time `from`
//   { stream, id, at, from, sent, delay, voices }       a track, from sample frame `at` of the mix
//   { stream, c, from, at, end, sent, delay, ... }      a clip, from sample frame `at` of its track

const LATE_START = 0.2; // seconds until a clip is heard whose track was silent before
const OPEN_AFTER = 3 * AUDIO_RATE; // frames a clip is remembered once it is over

// `only`: the one clip to be heard, if it isn't all of them.
const mixPlan = (stream, from, only) => ({ stream, from, only, sent: 0, delay: 0, given: 0, strips: new Map() });

function copyPlan(plan) {
  const voiceCopy = (v) => ({ ...v, inner: v.inner && copyPlan(v.inner), back: v.back && { ...v.back } });
  const copied = (map, copy) => new Map([...map].map(([key, x]) => [key, copy(x)]));
  const stripCopy = (s) => ({ ...s, voices: copied(s.voices, voiceCopy) });
  return { ...plan, strips: copied(plan.strips, stripCopy) };
}

// Numbers for streams. The same thing gets the same number when it is ordered again.
function streamNumbers() {
  const numbers = new Map();
  const about = new Map(); // number -> { m } of a clip or { id } of a track
  return {
    about: (stream) => about.get(stream),
    of(what, key) {
      if (!numbers.has(key)) numbers.set(key, numbers.size + 1);
      about.set(numbers.get(key), what);
      return numbers.get(key);
    },
  };
}

const emptyOrder = () => ({ ends: [], mixes: [], strips: [], voices: [], backs: [] });
const soundsOn = (effects) => clipEffects({ effects }, 'audio');

// Were too few pages of x sent to have `frames` come out of its effects?
const isShort = (x, frames) => x.sent * MIX_PAGE - x.delay < frames;

// Orders what is missing for the first `pieces` of a mix. `to`: { order, streams, hasMeters }.
function orderMix(plan, pieces, to) {
  while (plan.given < pieces) {
    to.order.ends.push({
      ...{ stream: plan.stream, number: plan.given++ },
      ...{ volume: project.volume, isMono: !!project.mono },
    });
  }
  while (isShort(plan, pieces * MIX_PAGE)) orderMixPage(plan, to);
}

function orderMixPage(plan, to) {
  const at = plan.sent * MIX_PAGE;
  const t = plan.from + at / AUDIO_RATE;
  for (const { id } of plan.only ? [trackById(plan.only.track)] : soundingTracks()) {
    if (plan.strips.has(id)) continue;
    const stream = to.streams.of({ id }, `${plan.stream} ${id} ${at}`);
    plan.strips.set(id, { stream, id, at, from: t, sent: 0, delay: 0, voices: new Map() });
  }
  const strips = [...plan.strips.values()].filter((s) => trackById(s.id));
  for (const s of strips) while (isShort(s, at + MIX_PAGE - s.at)) orderStripPage(plan, s, to);
  const effects = effectPage(soundsOn(stripEffects(MIX)), t);
  to.order.mixes.push({
    ...{ stream: plan.stream, number: plan.sent++, effects, hasMeters: !!to.hasMeters },
    strips: strips.map((s) => stripLevels(plan, s)),
  });
  plan.delay = effects.delay;
}

function stripLevels(plan, { stream, id }) {
  const t = trackById(id);
  const [left, right] = stripGains(t);
  const duck = plan.only ? null : duckOf(t);
  const under = duck && trackHeard(duck.under) && plan.strips.get(duck.under);
  return { stream, left, right, duck: under ? { under: under.stream, by: duck.by, back: duck.back } : undefined };
}

// ---------- One track ----------

function orderStripPage(plan, s, to) {
  const at = s.sent * MIX_PAGE;
  const until = at + MIX_PAGE;
  const opens = openVoices(plan, s, at, to);
  for (const [key, v] of s.voices) {
    if (v.end + OPEN_AFTER < at) s.voices.delete(key);
    else while (isShort(v, Math.min(until, v.end) - v.at)) orderClipPage(v, to);
  }
  const effects = effectPage(soundsOn(stripEffects(s.id)), s.from + at / AUDIO_RATE);
  to.order.strips.push({ stream: s.stream, number: s.sent++, opens, effects });
  s.delay = effects.delay;
}

// Opens the clips heard on the page from sample frame `at` on, or soon after.
function openVoices(plan, s, at, to) {
  const [a, b] = [at, at + MIX_PAGE].map((n) => s.from + n / AUDIO_RATE);
  const soon = b + Math.max(PREROLL, preroll());
  const opens = [];
  for (const c of plan.only ? [plan.only] : clipsNear(a, soon)) {
    if (c.track !== s.id || s.voices.has(c.id) || !hasSound(c)) continue;
    if (visibleTo(c) <= a || visibleFrom(c) >= soon) continue;
    opens.push(openVoice(s, c, at && visibleFrom(c) < a ? a + LATE_START : a, to));
  }
  return opens;
}

// Clip c's sound from timeline time t on.
function openVoice(s, c, t, to) {
  const from = soundStart(c, t);
  const frame = (time) => Math.round((time - s.from) * AUDIO_RATE);
  const at = frame(from);
  const stream = to.streams.of({ m: c.m }, `${s.stream} ${c.id} ${at}`);
  const { start, parts, bend } = clipReading(c, from);
  const v = { ...{ stream, c, from, at, parts, bend }, end: Math.max(at, frame(visibleTo(c))), sent: 0, delay: 0 };
  s.voices.set(c.id, v);
  let opening;
  if (c.back) v.back = { sent: 0, to: Math.round((mediaLength(c.m) - start) * AUDIO_RATE) };
  else ({ opening, inner: v.inner } = openMedia(c.m, start, `${stream}`, to));
  return { stream, opening, bend, endless: echoesOn(c), at, end: v.end };
}

// Reading media m from `start` seconds on. A sequence is a mix of its own, planned in `inner`.
function openMedia(m, start, key, { streams }) {
  if (!isSequence(m)) return { opening: { path: m.path, start } };
  const inner = mixPlan(streams.of({ m }, `${key} inside`), start);
  const frames = Math.max(0, Math.round((m.info.duration - start) * AUDIO_RATE));
  return { opening: { edit: inner.stream, frames }, inner };
}

// ---------- One clip ----------

function orderClipPage(v, to) {
  const page = clipPage(v, v.sent++);
  v.delay = page.effects.delay;
  to.order.voices.push(page);
  const frames = framesTaken(v, page);
  if (v.back) orderBackParts(v, frames, to);
  else if (v.inner) orderInside(v.c.m, v.inner, frames, to);
}

// The mix of sequence m, until there are so many sample frames of it.
function orderInside(m, inner, frames, to) {
  const all = Math.max(0, Math.round((m.info.duration - inner.from) * AUDIO_RATE));
  const pieces = Math.ceil(Math.min(all, frames) / MIX_PAGE);
  inSequence(m, () => orderMix(inner, pieces, { ...to, hasMeters: false }));
}

// The parts of a clip that plays backwards which are read by the time it is `frames` in.
function orderBackParts(v, frames, to) {
  const { m } = v.c;
  const { back } = v;
  while (back.to > 0 && back.sent < Math.ceil(frames / BACK_PART) + BACK_AHEAD) {
    const { first, next, ...part } = backPart(back.to);
    const { opening, inner } = openMedia(m, first / AUDIO_RATE, `${v.stream} ${back.sent}`, to);
    to.order.backs.push({ stream: v.stream, number: back.sent++, opening, ...part });
    if (inner) orderInside(m, inner, part.lead + part.frames, to);
    back.to = next;
  }
}
