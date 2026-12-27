'use strict';
// Sound at another speed that keeps its pitch, made in pieces by the engine
// (engine/core/src/sound/stretch.rs). A clip in a beat blend, or that plays at another speed or
// backwards, is stretched to follow (blend-math.js), which the mixer does (mixer/plan.js). Here
// is what that goes by, and reading a player that way for playing the edit or a file faster.

const STRETCH_PIECE = 1920; // sample frames: 40 ms
const STRETCH_REACH = 564; // a piece starts at most this far from where it should be, to join well

const NO_SOUND = new Float32Array(0);
const spliced = (a, b) => {
  const all = new Float32Array(a.length + b.length);
  all.set(a);
  all.set(b, a.length);
  return all;
};

const isStretched = (c) => playsOtherwise(c) || bentParts(c).length > 0;

// When clip c's sound starts, if playing starts at t. Sound before the media's
// start (a crossfade reaching back) is silence.
function soundStart(c, t) {
  const from = Math.max(t, visibleFrom(c));
  return isStretched(c) ? from : Math.max(from, c.start - c.in);
}

// Reads `player`, whose first sample is number `first` of the media, bent so that
// media sample at(t) is heard at timeline time t.
function stretched(player, first, from, at) {
  const heard = nothingHeard(first);
  let made = 0; // sample frames given out so far
  let next = at(from); // where the piece before would carry on
  let done = false;

  const goalAfter = (pieces) => at(from + (made + pieces * STRETCH_PIECE) / AUDIO_RATE);

  // The goals of the next pieces that can be made now, `most` at most, and of the one
  // after them. `end`: the media's sample they need the sound up to.
  const readyGoals = (most) => {
    const goals = [goalAfter(0)];
    let start = next; // how far on the piece before can carry on
    let end = next;
    while (goals.length <= most) {
      const goal = goals.at(-1);
      const need = Math.max(start, goal + STRETCH_REACH) + STRETCH_PIECE;
      if (!readUpTo(player, heard, need)) break;
      done = goal >= heard.first + heard.s.length / 2;
      if (done) break;
      goals.push(goalAfter(goals.length));
      start = goal + STRETCH_REACH + STRETCH_PIECE;
      end = Math.max(end, need);
    }
    return { goals, end };
  };

  return {
    readAudio(most) {
      if (done) return NO_SOUND;
      const { goals, end } = readyGoals(Math.max(1, Math.floor(most / (2 * STRETCH_PIECE))));
      if (goals.length < 2) return NO_SOUND;
      const first = Math.max(heard.first, Math.min(next, goals[0] - STRETCH_REACH));
      const part = heard.s.slice(2 * (first - heard.first), 2 * (end - heard.first));
      const out = ob.stretch(part, first, next, goals);
      next = out.next;
      made += out.sound.length / 2;
      forgetBefore(heard, Math.min(next, goalAfter(0)) - 4 * STRETCH_REACH);
      return out.sound;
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
const nothingHeard = (first) => ({ s: NO_SOUND, first, reads: [], mark: null });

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
    heard.s = spliced(heard.s, s);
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
