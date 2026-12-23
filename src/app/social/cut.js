'use strict';
// Working out the cut of a social clip: which part of which clip shows when. There are two
// ways: the best moments of every clip, on the beat of a song if there is one, or what
// people say, without the pauses and slips. No page elements here (test/social-cut.test.js).
//
// Both take sources, [{ length, still, seen (see bestPart), words, peaks }], and give
// { shots: [{ source, start, end, in }], left (sources that did not fit) }: seconds of the
// timeline, and of the media for `in`.

const LEAST_SHOT = 0.35; // seconds
const STILL_SHOTS = 2; // how often the same photo may show
const TALK_ROOM = [0.12, 0.3]; // seconds kept before the first word of a part and after its last
const TALK_CHANGE = 3.5; // seconds until the picture changes size while someone talks on
const SENTENCE_NEAR = [-0.25, 0.12]; // how far from the length asked for a clip may end, as a share of it
const CUTAWAY = 1.8; // seconds of a clip in which nobody talks

// Half a usual shot, in seconds: a number of beats of the song that comes near the pace,
// or without a song simply that pace.
function halfShot(pace, bpm) {
  if (!bpm) return pace / 2;
  const beat = 60 / bpm;
  const beats = [0.5, 1, 2, 4].reduce((a, b) => {
    const off = (n) => Math.abs(Math.log((n * beat * 2) / pace));
    return off(b) < off(a) ? b : a;
  });
  return beats * beat;
}

// Who is on when: every source in turn, again and again, as long as it has something left
// to show. `rhythm` counts in units of `unit` seconds. Gives [{ source, start, len }].
function dealShots(sources, rhythm, unit, length) {
  const left = sources.map((s) => (s.still ? STILL_SHOTS * rhythm[0] : Math.floor(s.length / unit + 1e-6)));
  const slots = [];
  const total = Math.floor(length / unit + 1e-6);
  let [at, next] = [0, 0];
  while (at < total && left.some(Boolean)) {
    while (!left[next]) next = (next + 1) % sources.length;
    const len = Math.min(rhythm[slots.length % rhythm.length], total - at, left[next]);
    slots.push({ source: next, start: at * unit, len: len * unit });
    left[next] -= len;
    at += len;
    next = (next + 1) % sources.length;
  }
  return slots;
}

// The unit that shots are counted in, and the rhythm in it. A clip too short for a quick
// shot still gets one if a smaller unit allows it.
function shotUnits(sources, style, bpm) {
  const lengths = sources.filter((s) => !s.still && s.length >= LEAST_SHOT).map((s) => s.length);
  let unit = halfShot(style.pace, bpm);
  let finer = 1;
  while (Math.min(...lengths) < unit && unit / 2 >= LEAST_SHOT) {
    unit /= 2;
    finer *= 2;
  }
  return { unit, rhythm: style.rhythm.map((n) => n * finer), quick: finer };
}

// The best moments. `style`: its pace and rhythm; `bpm` of the song, if there is one.
function cutMoments(sources, style, { length, bpm }) {
  const { unit, rhythm, quick } = shotUnits(sources, style, bpm);
  // Everyone should be in it, if need be with quick shots.
  const usual = rhythm.reduce((a, b) => a + b, 0) / rhythm.length;
  const slots = dealShots(sources, length / unit / usual < sources.length ? [quick] : rhythm, unit, length);
  // Each clip's shots are in the order it was filmed in: one from each stretch of it.
  const turns = new Map();
  for (const s of slots) turns.set(s.source, [...(turns.get(s.source) || []), s]);
  for (const [source, own] of turns) {
    const { still, length: whole, seen } = sources[source];
    const used = own.reduce((sum, s) => sum + s.len, 0);
    let from = 0;
    for (const s of own) {
      const room = s.len + ((whole - used) * s.len) / used;
      s.in = still ? 0 : bestPart(seen, [from, from + room], s.len);
      from += room;
    }
  }
  const shots = slots.map((s) => ({ source: s.source, start: s.start, end: s.start + s.len, in: s.in }));
  return { shots: onFrames(shots), left: sources.length - turns.size };
}

// Shots that start and end on frames of the project and still touch.
function onFrames(shots) {
  const snapped = shots
    .map((s) => ({ ...s, start: snapFrame(s.start), end: snapFrame(s.end) }))
    .filter((s) => s.end - s.start > frameDur() / 2);
  // What went on from the shot before still does, so that no sound is heard twice.
  for (const [i, s] of snapped.entries()) {
    const before = snapped[i - 1];
    if (before?.source !== s.source) continue;
    const ended = before.in + before.end - before.start;
    if (Math.abs(ended - s.in) < 1.5 * frameDur()) s.in = ended;
  }
  return snapped;
}

// ---------- What people say ----------

// The parts of a talking clip worth keeping, as [from, to] of the media: without the
// slips, pauses and loose ends that Touch up would take out (touchup/plan.js).
function talkingParts({ words, peaks, perSecond, length }) {
  const cuts = planCuts({
    ...{ words, peaks, perSecond, range: [0, length] },
    how: { ends: true, slips: true, pause: 0.7 },
  }).filter((c) => c.sure);
  const first = Math.max(0, words[0].from - TALK_ROOM[0]);
  const last = Math.min(length, words[words.length - 1].to + TALK_ROOM[1]);
  const parts = [];
  let from = first;
  for (const [a, b] of joinedCuts(cuts)) {
    if (b <= from) continue;
    if (a >= last) break;
    if (a > from) parts.push([from, a]);
    from = b;
  }
  if (from < last) parts.push([from, last]);
  return parts.filter(([a, b]) => b - a >= LEAST_SHOT);
}

// Divides a long part where a sentence, or else a word, starts, so that the picture can
// change size there.
function dividedPart([from, to], words) {
  const parts = [];
  while (to - from > 1.6 * TALK_CHANGE) {
    const starts = words.filter((w) => w.from > from + 0.5 * TALK_CHANGE && w.from < from + 1.5 * TALK_CHANGE);
    const isStart = (w) => endsSentence(words[words.indexOf(w) - 1]);
    const best = starts.find(isStart) || starts.find((w) => w.from > from + TALK_CHANGE);
    if (!best || to - best.from < LEAST_SHOT) break;
    parts.push([from, best.from]);
    from = best.from;
  }
  return [...parts, [from, to]];
}

// How much of a part to use when `room` seconds are left of `length`: up to the end of a
// sentence, if one ends near there, or else of a word.
function partWithin([from, to], words, room, length) {
  if (to - from <= room) return [from, to];
  const said = words.filter((w) => w.from >= from && w.to <= to);
  const [least, most] = SENTENCE_NEAR.map((k) => from + room + k * length);
  const last =
    said.findLast((w) => endsSentence(w) && w.to >= least && w.to <= most) || said.findLast((w) => w.to <= from + room);
  return last ? [from, Math.min(to, last.to + 0.1)] : null;
}

function cutTalk(sources, { length }) {
  const shots = [];
  const used = new Set();
  let at = 0;
  const add = (source, [from, to]) => {
    shots.push({ source, start: at, end: at + to - from, in: from });
    used.add(source);
    at += to - from;
  };
  for (const [i, s] of sources.entries()) {
    const room = () => length - at;
    if (!s.words?.length) {
      const len = Math.min(CUTAWAY, room(), s.still ? CUTAWAY : s.length);
      if (len < LEAST_SHOT) continue;
      const from = s.still ? 0 : bestPart(s.seen, [0, s.length], len);
      add(i, [from, from + len]);
      continue;
    }
    for (const whole of talkingParts(s)) {
      const part = partWithin(whole, s.words, room(), length);
      if (part && part[1] - part[0] >= LEAST_SHOT) for (const p of dividedPart(part, s.words)) add(i, p);
      if (!part || part[1] < whole[1] - 1e-6) return { shots: onFrames(shots), left: sources.length - used.size };
    }
  }
  return { shots: onFrames(shots), left: sources.length - used.size };
}

// ---------- The words on the picture ----------

// When each of these lines shows, as [from, to]: the first right away, the others spread
// over the rest and coming in on a cut, the last until the end.
function lineTimes(count, shots) {
  const end = shots[shots.length - 1].end;
  const starts = [0];
  for (let i = 1; i < count; i++) {
    const wanted = (end * i) / count;
    const free = shots.map((s) => s.start).filter((t) => t > starts[i - 1] + 0.6);
    if (!free.length) break;
    starts.push(free.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a)));
  }
  if (count === 1) return [[0, Math.min(end, Math.max(3, snapFrame(end * 0.3)))]];
  return starts.map((from, i) => [from, starts[i + 1] ?? end]);
}
