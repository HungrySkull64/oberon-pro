'use strict';
// A clip's sound in timeline order, ready to be mixed. Most clips are read
// straight from the engine. One in a beat blend, or that plays at another speed or
// backwards, is stretched to follow (blend-math.js) without changing its pitch: the sound is cut into short
// pieces, laid closer together or further apart, each moved a little to where it
// joins the one before best, and crossfaded.

const STRETCH_PIECE = 1920; // sample frames: 40 ms
const STRETCH_REACH = 560; // how far a piece may move to join well
const STRETCH_LOOSE = 240; // up to this far out of place (5 ms), just carry on

const isStretched = (c) => playsOtherwise(c) || bentParts(c).length > 0;

// When clip c's sound starts, if playing starts at t. Sound before the media's
// start (a crossfade reaching back) is silence.
function soundStart(c, t) {
  const from = Math.max(t, visibleFrom(c));
  return isStretched(c) ? from : Math.max(from, c.start - c.in);
}

// Starts reading clip c from timeline time `from`. Gives back the same
// readAudio, ended and stop as an engine player, and mark (playback/recall.js).
function openSound(c, from) {
  const player = recalled(c.back ? backwardsSound(c.m) : makePlayer(c.m, { w: 2, h: 2 }, { video: false }));
  const parts = bentParts(c);
  const echoes = blendsOf(c).some((b) => b.mix === 'echo' && b.side === 'leaving');
  const whole = (sound) => (echoes ? thenSilence(sound) : sound);
  if (!isStretched(c)) {
    player.start(mediaTime(c, from));
    return whole(player);
  }
  // Backwards, time runs from the media's end.
  const readAt = (t) => (c.back ? mediaLength(c.m) - soundTime(c, t, parts) : soundTime(c, t, parts));
  const first = Math.max(0, readAt(from) - (2 * STRETCH_REACH) / AUDIO_RATE);
  player.start(first);
  const at = (t) => Math.round(readAt(t) * AUDIO_RATE);
  return whole(stretched(player, Math.round(first * AUDIO_RATE), from, at));
}

// An echo goes on after the song's own sound has run out.
const thenSilence = (player) => ({
  readAudio(most) {
    const s = player.readAudio(most);
    return s.length || !player.ended() ? s : new Float32Array(STRETCH_PIECE * 2);
  },
  ended: () => false,
  stop: () => player.stop(),
  mark: () => player.mark(),
});

// Reads `player`, whose first sample is number `first` of the media, bent so that
// media sample at(t) is heard at timeline time t.
function stretched(player, first, from, at) {
  const heard = nothingHeard(first);
  let made = 0; // sample frames given out so far
  let next = at(from); // where the piece before would carry on
  let done = false;

  const piece = () => {
    const goal = at(from + made / AUDIO_RATE);
    const need = Math.max(next, goal + STRETCH_REACH) + STRETCH_PIECE + 4;
    if (!readUpTo(player, heard, need)) return null;
    if (goal >= heard.first + heard.s.length / 2) {
      done = true;
      return null;
    }
    const exact = at(from + (made + STRETCH_PIECE) / AUDIO_RATE) - goal === STRETCH_PIECE;
    let to = exact ? goal : next;
    if (!exact && Math.abs(next - goal) > STRETCH_LOOSE) to = bestJoin(heard, next, goal);
    const out = crossfaded(heard, next, to);
    next = to + STRETCH_PIECE;
    made += STRETCH_PIECE;
    forgetBefore(heard, Math.min(next, goal) - 4 * STRETCH_REACH);
    return out;
  };

  return {
    readAudio(most) {
      const pieces = [];
      do {
        const p = done ? null : piece();
        if (!p) break;
        pieces.push(p);
      } while ((pieces.length + 1) * STRETCH_PIECE * 2 <= most);
      const out = new Float32Array(pieces.length * STRETCH_PIECE * 2);
      pieces.forEach((p, i) => out.set(p, i * STRETCH_PIECE * 2));
      return out;
    },
    ended: () => done,
    stop: () => player.stop(),
    mark() {
      const start = markBefore(player, heard, Math.min(next, at(from + made / AUDIO_RATE)) - 2 * STRETCH_REACH);
      const was = [made, next, done];
      return () => {
        start.back();
        Object.assign(heard, nothingHeard(start.first));
        [made, next, done] = was;
      };
    },
  };
}

// The media's sound around where a stretched player is: samples `s` from media sample
// `first` on, which came in `reads`: { first, back }, back being the mark before it.
const nothingHeard = (first) => ({ s: new Float32Array(0), first, reads: [], mark: null });

// Where to read again from to have media sample n on: what is held already was made
// with the settings of the time.
function markBefore(player, heard, n) {
  const { reads } = heard;
  if (reads.length) return reads.findLast((r) => r.first <= n) || reads[0];
  heard.mark ||= player.mark();
  return { first: heard.first, back: heard.mark };
}

// Reads on until `heard` reaches media sample `end`, or the media is over. False
// if the engine hasn't decoded that far yet.
function readUpTo(player, heard, end) {
  while (heard.first + heard.s.length / 2 < end) {
    heard.mark ||= player.mark?.();
    const s = player.readAudio(AUDIO_RATE / 2);
    if (!s.length) return player.ended();
    heard.reads.push({ first: heard.first + heard.s.length / 2, back: heard.mark });
    heard.mark = null;
    const all = new Float32Array(heard.s.length + s.length);
    all.set(heard.s);
    all.set(s, heard.s.length);
    heard.s = all;
  }
  return true;
}

function forgetBefore(heard, n) {
  const gone = n - heard.first;
  if (gone < AUDIO_RATE / 2) return; // not worth copying for
  heard.s = heard.s.slice(gone * 2);
  heard.first = n;
  while (heard.reads[1]?.first <= n) heard.reads.shift();
}

// Media sample frame n of channel ch; silence before the start and after the end.
const heardAt = (heard, n, ch) => heard.s[(n - heard.first) * 2 + ch] || 0;

// One piece that carries on from `a` and ends up in the sound at `b`.
function crossfaded(heard, a, b) {
  const out = new Float32Array(STRETCH_PIECE * 2);
  for (let i = 0; i < STRETCH_PIECE; i++) {
    const k = a === b ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / STRETCH_PIECE);
    for (let ch = 0; ch < 2; ch++)
      out[2 * i + ch] = heardAt(heard, a + i, ch) * (1 - k) + heardAt(heard, b + i, ch) * k;
  }
  return out;
}

// The place near `goal` where the sound is most like the sound at `from`: looked
// for in steps of four samples, then exactly.
function bestJoin(heard, from, goal) {
  const alike = (to, step) => {
    let same = 0;
    let size = 1e-9;
    for (let i = 0; i < STRETCH_PIECE; i += step) {
      const x = heardAt(heard, from + i, 0) + heardAt(heard, from + i, 1);
      const y = heardAt(heard, to + i, 0) + heardAt(heard, to + i, 1);
      same += x * y;
      size += y * y;
    }
    return same / Math.sqrt(size);
  };
  const best = (places, step) => {
    let top = { to: goal, score: -Infinity };
    for (const to of places) {
      const score = alike(to, step);
      if (score > top.score) top = { to, score };
    }
    return top.to;
  };
  const range = (middle, reach, step) =>
    Array.from({ length: Math.floor((2 * reach) / step) + 1 }, (_, i) => middle - reach + i * step);
  return best(range(best(range(goal, STRETCH_REACH, 4), 8), 3, 1), 2);
}
