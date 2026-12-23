'use strict';
// Finding the best part of a clip: where something happens, in good light, without a cut
// in the middle. It goes by small pictures taken all through the clip (glimpses.js) and by
// how loud it is. No page elements here (test/social-cut.test.js).

const TOO_DARK = 0.07; // of full light: a covered lens, a fade
const TOO_BRIGHT = 0.95;
const JUMP = 0.22; // change from one picture to the next (0..1) that is a cut or a bump
const JUMP_COSTS = 3; // as many of the best pictures as a jump inside a part takes away

// What one small picture (RGBA bytes, `w` wide) looks like, beside the one before:
// { light, detail, change }, each 0..1, and its brightness by pixel, for the next.
function pictureFacts(data, w, before) {
  const grey = new Float32Array(data.length / 4);
  let [light, detail, change] = [0, 0, 0];
  for (let i = 0; i < grey.length; i++) {
    grey[i] = (0.3 * data[4 * i] + 0.59 * data[4 * i + 1] + 0.11 * data[4 * i + 2]) / 255;
    light += grey[i];
    if (i % w) detail += Math.abs(grey[i] - grey[i - 1]);
    if (before) change += Math.abs(grey[i] - before[i]);
  }
  const n = grey.length;
  return { light: light / n, detail: detail / n, change: change / n, grey };
}

// Numbers beside the highest usual one among them (0..1), so clips of every kind compare.
function besideUsual(list) {
  const high = [...list].sort((a, b) => a - b)[Math.floor(list.length * 0.9)] || 0;
  return list.map((x) => (high > 0 ? Math.min(1, x / high) : 0));
}

// How good each picture is (0..1), and where the clip jumps: { scores, jumps }.
// facts: of the pictures in turn; loud: how loud it is at each.
function scorePictures(facts, loud) {
  const jumps = facts.map((f, i) => i > 0 && f.change > JUMP);
  const moving = besideUsual(facts.map((f, i) => (jumps[i] ? 0 : f.change)));
  const detailed = besideUsual(facts.map((f) => f.detail));
  const sounding = besideUsual(loud);
  const scores = facts.map(({ light }, i) => {
    if (light < TOO_DARK || light > TOO_BRIGHT) return 0;
    return 0.2 + 0.4 * moving[i] + 0.2 * detailed[i] + 0.2 * sounding[i];
  });
  return { scores, jumps };
}

// Where the best `len` seconds between media times `from` and `to` start. seen: { rate
// (pictures a second), scores, jumps }, or null if the clip has not been looked at: then
// the middle.
function bestPart(seen, [from, to], len) {
  const middle = from + Math.max(0, to - from - len) / 2;
  if (!seen?.scores.length || to - from <= len) return middle;
  const { rate, scores, jumps } = seen;
  const count = Math.max(1, Math.round(len * rate));
  let best = [-Infinity, middle];
  for (let i = Math.ceil(from * rate); i / rate + len <= to + 1e-9; i++) {
    let sum = 0;
    for (let k = i; k < i + count; k++) {
      sum += scores[k] ?? 0;
      if (k > i && jumps[k]) sum -= JUMP_COSTS;
    }
    // Where nothing stands out, rather the middle, where people hold a camera still.
    const off = Math.abs(i / rate - middle) / (to - from);
    if (sum / count - 0.05 * off > best[0]) best = [sum / count - 0.05 * off, i / rate];
  }
  return best[1];
}

// Which `len` seconds of a song to use: from a bar on, full of sound, and rather where it
// has just got going. bars: from sound/song-shape.js's barLevels.
function bestOfSong(bars, len, duration) {
  if (bars.length < 2) return 0;
  const count = Math.max(1, Math.ceil(len / (bars[1].at - bars[0].at) - 0.01));
  let best = [-Infinity, 0];
  bars.forEach(({ at, level }, i) => {
    if (at < 0 || (at + len > duration && i)) return;
    const part = bars.slice(i, i + count);
    const full = part.reduce((sum, b) => sum + b.level, 0) / part.length;
    const lift = Math.max(0, Math.min(1, level - (bars[i - 1]?.level ?? level)));
    const score = full + 0.6 * lift - 0.0005 * at;
    if (score > best[0]) best = [score, at];
  });
  return best[1];
}
