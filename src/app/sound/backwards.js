'use strict';
// A media file's sound from last to first, for clips that play backwards. The engine
// only reads forwards, so it is read in pieces, the last one first, and each is turned
// round. It has the engine player's start, readAudio, ended and stop; its time 0 is the
// media's end. No page elements here (test/backwards.test.js).

const BACK_PIECE = 144000; // sample frames in a piece: 3 s
const BACK_LEAD = 4800; // read before each and thrown away: a decoder needs a moment to get going
const BACK_JOIN = 240; // pieces overlap this much and are crossfaded, as some files can't be read from an exact place

// Opens the piece of the media that ends at sample frame `to`: s has its sound, and
// before that what it overlaps with the piece heard next.
function openBackPiece(m, to) {
  const from = Math.max(0, to - BACK_PIECE);
  const base = from - BACK_JOIN;
  const first = Math.max(0, base - BACK_LEAD);
  const player = makePlayer(m, { w: 2, h: 2 }, { video: false });
  player.start(first / AUDIO_RATE);
  return { player, from, to, s: new Float32Array(2 * (to - base)), got: first - base };
}

// Reads on in a piece. True once it is all there; where the media has no sound, it is silent.
function fillBackPiece(p) {
  const frames = p.s.length / 2;
  while (p.got < frames) {
    const s = p.player.readAudio(AUDIO_RATE);
    if (!s.length) return p.player.ended();
    const skip = Math.max(0, -p.got);
    p.s.set(s.subarray(2 * skip, 2 * Math.max(skip, frames - p.got)), 2 * Math.max(0, p.got));
    p.got += s.length / 2;
  }
  return true;
}

// The piece turned round. `before`: what the one heard before it went on with.
function turnedRound(p, before) {
  const s = new Float32Array(p.s.length);
  const last = s.length / 2 - 1;
  for (let i = 0; i <= last; i++) for (let ch = 0; ch < 2; ch++) s[2 * i + ch] = p.s[2 * (last - i) + ch];
  const frames = p.to - p.from;
  const join = before ? Math.min(BACK_JOIN, frames) : 0;
  for (let i = 0; i < 2 * join; i++) {
    const k = ((i >> 1) + 0.5) / join;
    s[i] = s[i] * k + before[i] * (1 - k);
  }
  return { s: s.subarray(0, 2 * frames), after: s.subarray(2 * frames) };
}

function backwardsSound(m) {
  let pieces = []; // being read, the one heard first in front
  let end = 0; // where the next one ends
  let ready = null; // { s, after }: what is still to be given out of the one heard now
  let after = null; // what came after the one before

  const openAhead = () => {
    while (pieces.length < 2 && end > 0) {
      pieces.push(openBackPiece(m, end));
      end = pieces.at(-1).from;
    }
  };
  const stop = () => {
    for (const p of pieces) p.player.stop();
    [pieces, ready, after] = [[], null, null];
  };
  const turnNext = () => {
    const [isThere] = pieces.map(fillBackPiece); // all of them, so they decode side by side
    if (!isThere) return false;
    const p = pieces.shift();
    p.player.stop();
    ready = turnedRound(p, after);
    after = ready.after;
    openAhead();
    return true;
  };
  return {
    stop,
    start(t) {
      stop();
      end = Math.round((mediaLength(m) - t) * AUDIO_RATE);
      openAhead();
    },
    readAudio(most) {
      if (!ready && !turnNext()) return new Float32Array(0);
      const s = ready.s.slice(0, most - (most % 2));
      ready.s = ready.s.subarray(s.length);
      if (!ready.s.length) ready = null;
      return s;
    },
    ended: () => !ready && !pieces.length,
  };
}
