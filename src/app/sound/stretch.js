'use strict';
// A clip's sound in timeline order, ready to be mixed. Most clips are read
// straight from the engine. One in a beat blend, or that plays at another speed or
// backwards, is stretched to follow (blend-math.js) without changing its pitch. The engine
// makes that sound in pieces (engine/core/src/sound/stretch.rs); this reads the media for
// it and says where in the media each piece should be.

const STRETCH_PIECE = 1920; // sample frames: 40 ms
const STRETCH_REACH = 564; // a piece starts at most this far from where it should be, to join well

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
      if (done) return new Float32Array(0);
      const { goals, end } = readyGoals(Math.max(1, Math.floor(most / (2 * STRETCH_PIECE))));
      if (goals.length < 2) return new Float32Array(0);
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
