'use strict';
// How a word of a text moves as it is said: it pops or bounces, and is then still
// (test/word-moves.test.js). No page elements here; paint.js draws it.

const POP = { takes: 0.28, top: 0.35, swell: 0.2 }; // seconds; its biggest moment, as a share; how much bigger
const BOUNCE = { first: 0.3, second: 0.18, high: 0.32, again: 0.08 }; // seconds of both hops; their heights, of a letter

// From 0 to 1 and slower towards the end.
const easeOff = (share) => 1 - (1 - share) ** 2;
// Up from the ground and back to it, as something thrown: 0, 1 and 0.
const hop = (share) => 4 * share * (1 - share);

// `from`: how big it is when it starts.
function popSize(since, from, swell) {
  const share = since / POP.takes;
  if (share < POP.top) return from + (1 + swell - from) * easeOff(share / POP.top);
  return 1 + swell * (1 - easeOff((share - POP.top) / (1 - POP.top)));
}

// How high it is. A word that `comes` falls in instead of jumping up first.
function bounceHeight(since, comes) {
  const at = comes ? since + BOUNCE.first / 2 : since;
  if (at < BOUNCE.first) return BOUNCE.high * hop(at / BOUNCE.first);
  const again = (at - BOUNCE.first) / BOUNCE.second;
  return again < 1 ? BOUNCE.again * hop(again) : 0;
}

// The move of a word `w` wide, `since` seconds after it is said: { scale, up }, `up` in
// project pixels, or null if it is still. p: the text's values.
function wordMove(p, w, since) {
  const comes = p.say === 'come';
  if (since < -1e-6) return null;
  if (p.sayMove === 'pop' && since < POP.takes) {
    // A long word grows less, or it would cover the ones beside it.
    const swell = Math.min(POP.swell, (0.4 * p.size) / Math.max(w, 1));
    return { scale: popSize(since, comes ? 0.6 : 1, swell), up: 0 };
  }
  if (p.sayMove !== 'bounce') return null;
  const up = bounceHeight(since, comes) * p.size;
  return up > 0 ? { scale: 1, up } : null;
}
