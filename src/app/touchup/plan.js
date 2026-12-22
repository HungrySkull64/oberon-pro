'use strict';
// What Touch up would take out of a clip: the loose start and end, long pauses
// and slips. It goes by how loud the sound is (peaks) and by the words
// heard, if there are any. No page elements here (test/touchup.test.js). Times are
// seconds in the media.

const LEAD_IN = 0.35; // seconds left before the first word
const LEAD_OUT = 1.2; // seconds left after the last one, for the fade
const MIN_CUT = 0.12; // seconds; anything shorter isn't worth a cut
const NOISE_MOST = 1.5; // seconds; a longer sound without words is left alone
const NOISE_SURE = 0.9; // seconds; past this it may well be a laugh

// Below this (0..1) the sound counts as quiet. It lies between the room's own
// noise and the voice, so recordings with a hiss work too.
function quietLevel(peaks, perSecond, a, b) {
  const part = Array.from(peaks.slice(Math.floor(a * perSecond), Math.ceil(b * perSecond)));
  if (!part.length) return 0;
  part.sort((x, y) => x - y);
  const db = (share) => 20 * Math.log10(Math.max(1e-5, part[Math.floor(share * (part.length - 1))]));
  const [room, voice] = [db(0.1), db(0.9)];
  const level = Math.max(room + Math.min(10, 0.35 * (voice - room)), voice - 35);
  return Math.pow(10, Math.min(level, voice - 12) / 20);
}

// Stretches of [a, b) with sound in them, as [from, to]. Gaps shorter than `join`
// don't split one, and clicks shorter than `least` don't count.
function loudRuns(peaks, perSecond, a, b, { join = 0.25, least = 0.08 } = {}) {
  const quiet = quietLevel(peaks, perSecond, a, b);
  const runs = [];
  const end = Math.min(peaks.length, Math.floor(b * perSecond));
  for (let i = Math.max(0, Math.ceil(a * perSecond)); i < end; i++) {
    if (peaks[i] <= quiet) continue;
    const t = i / perSecond;
    const last = runs[runs.length - 1];
    if (last && t - last[1] < join) last[1] = t + 1 / perSecond;
    else runs.push([t, t + 1 / perSecond]);
  }
  return runs.filter(([x, y]) => y - x >= least);
}

// The quietest moment between word k and the one before it: where to cut.
function edgeBefore(words, k, peaks, perSecond, [a, b]) {
  if (k >= words.length) return b;
  const w = words[k];
  const before = k > 0 ? words[k - 1].to : a;
  const from = Math.max(a, Math.min(Math.max(before, w.from - 0.35), w.from - 0.06));
  let best = [Infinity, w.from];
  for (let i = Math.floor(from * perSecond); i <= Math.floor((w.from + 0.02) * perSecond); i++) {
    const loud = Math.max(peaks[i - 1] || 0, peaks[i] || 0, peaks[i + 1] || 0);
    if (loud <= best[0]) best = [loud, i / perSecond];
  }
  return Math.max(a, best[1]);
}

// Where the talking starts and ends. Words are surest; without them, a short
// noise far from the rest (a click, a cough, a chair) isn't talking.
function talkSpan(runs, words) {
  if (!runs.length) return null;
  if (words?.length) {
    const near = (t) => runs.find(([x, y]) => t >= x - 0.4 && t <= y + 0.4);
    const [first, last] = [words[0].from, words[words.length - 1].from];
    return [Math.min(first, near(first)?.[0] ?? first), Math.max(last + 0.3, near(last)?.[1] ?? 0)];
  }
  const list = [...runs];
  const stray = (r, gap) => list.length > 1 && r[1] - r[0] < 0.6 && gap > 1.2;
  while (stray(list[0], list[1]?.[0] - list[0][1])) list.shift();
  while (stray(list[list.length - 1], list[list.length - 1][0] - list[list.length - 2]?.[1])) list.pop();
  return [list[0][0], list[list.length - 1][1]];
}

function endCuts([a, b], span) {
  const start = { kind: 'start', from: a, to: Math.max(a, span[0] - LEAD_IN), sure: true };
  const end = { kind: 'end', from: Math.min(b, span[1] + LEAD_OUT), to: b, sure: true };
  return [start, end];
}

// Gaps between sounds longer than `longest`, with some of each left in.
function pauseCuts(runs, span, longest) {
  const keep = longest > 1 ? 0.5 : 0.3;
  const inside = runs.filter(([x, y]) => y > span[0] && x < span[1]);
  return inside.slice(1).flatMap(([next], i) => {
    const [from, len] = [inside[i][1], next - inside[i][1]];
    if (len < longest) return [];
    return [{ kind: 'pause', from: from + keep / 2, to: next - keep / 2, sure: true, length: len, keep }];
  });
}

// Short sounds by themselves that aren't words: coughs, clicks, an "um" that
// wasn't recognized.
function noiseCuts(runs, words, span) {
  return runs.flatMap(([x, y], i) => {
    const [before, after] = [runs[i - 1]?.[1] ?? -Infinity, runs[i + 1]?.[0] ?? Infinity];
    const alone = x - before >= 0.3 && after - y >= 0.3 && y - x < NOISE_MOST;
    const spoken = words.some((w) => w.from > x - 0.3 && w.from < y + 0.25);
    if (!alone || spoken || x < span[0] || y > span[1]) return [];
    return [{ kind: 'noise', from: x - 0.08, to: Math.min(after - 0.15, y + 0.4), sure: y - x < NOISE_SURE }];
  });
}

function slipCuts(words, peaks, perSecond, range) {
  const edge = (k) => edgeBefore(words, k, peaks, perSecond, range);
  return findSlips(words).map((s) => ({
    kind: s.kind,
    from: edge(s.first),
    to: edge(s.next),
    sure: s.sure,
    text: s.text,
  }));
}

// Everything found in [a, b) of the media: [{ kind, from, to, sure, … }], in order.
// how: { ends, pause (longest allowed, 0 for any), slips }. words: null if unknown.
function planCuts({ peaks, perSecond, words, range, how }) {
  const runs = loudRuns(peaks, perSecond, ...range);
  const span = talkSpan(runs, words);
  if (!span) return [];
  const found = [];
  if (how.slips && words) found.push(...slipCuts(words, peaks, perSecond, range), ...noiseCuts(runs, words, span));
  if (how.pause) found.push(...pauseCuts(runs, span, how.pause));
  if (how.ends) found.push(...endCuts(range, span));
  return found.filter((c) => c.to - c.from >= MIN_CUT).sort((x, y) => x.from - y.from || x.to - y.to);
}

// Cuts that touch or overlap, as one: [[from, to], …].
function joinedCuts(cuts) {
  const out = [];
  for (const { from, to } of [...cuts].sort((x, y) => x.from - y.from)) {
    const last = out[out.length - 1];
    if (last && from <= last[1] + 0.05) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

const cutSeconds = (cuts) => joinedCuts(cuts).reduce((sum, [x, y]) => sum + y - x, 0);

// How much louder (dB) the voice should be to sound full, going by its usual
// loud moments rather than its one loudest.
function voiceBoost(peaks, perSecond, a, b) {
  const quiet = quietLevel(peaks, perSecond, a, b);
  const loud = Array.from(peaks.slice(Math.floor(a * perSecond), Math.ceil(b * perSecond))).filter((p) => p > quiet);
  if (!loud.length) return 0;
  loud.sort((x, y) => x - y);
  const usual = 20 * Math.log10(loud[Math.floor(loud.length * 0.75)]);
  return Math.max(0, Math.min(24, Math.round(-9 - usual)));
}

// How to frame a picture that is small, or a different shape from the project, over a
// blurred copy of itself: Backdrop's settings, or null if it already fills the frame.
function framing(video, project) {
  const fit = Math.min(project.w / video.width, project.h / video.height);
  const fills = Math.max(project.w / video.width, project.h / video.height) / fit; // 1: same shape
  const small = video.width * video.height < project.w * project.h * 0.4;
  if (fills < 1.02 && !small) return null;
  return { size: fills < 1.02 ? 87 : 100, zoom: Math.round(fills * 108) };
}
