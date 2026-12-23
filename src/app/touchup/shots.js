'use strict';
// Which camera to show in a podcast recorded with several: the one of whoever is
// talking. No page elements here (test/touchup-stack.test.js). Times are seconds from the
// start of the stack.

const SHOT_LEAST = 2; // seconds; a shorter "yes" doesn't get the picture
const SHOT_EARLY = 0.15; // seconds the picture changes before the voice

// [{ at, layer }, …]: from each time on, that layer's camera. `layers` are the talking
// ones with a picture (stack.js), with their `turns`.
function cameraShots(layers) {
  const turns = layers
    .flatMap((layer) => layer.turns.map(([from, to]) => ({ from, to, layer })))
    .sort((a, b) => a.from - b.from);
  const shots = [];
  let until = 0; // when the one in the picture stops talking
  for (const { from, to, layer } of turns) {
    const now = shots[shots.length - 1];
    if (now?.layer === layer) {
      until = Math.max(until, to);
      continue;
    }
    // Talking over someone gets the picture once that one is done.
    const at = Math.max(from, Math.min(until, to));
    if (now && to - at < SHOT_LEAST) continue;
    shots.push({ at: shots.length ? Math.max(0, at - SHOT_EARLY) : 0, layer });
    until = to;
  }
  return shots;
}

// How see-through a layer's picture has to be for the shots: [{ at, shown }, …]. `order`:
// the layers from the top down. One at the bottom always shows, once those over it don't.
function shownTimes(layer, order, shots) {
  if (order[order.length - 1] === layer) return [];
  const all = shots.map((s) => ({ at: s.at, shown: s.layer === layer }));
  return all.filter((s, i) => !i || all[i - 1].shown !== s.shown);
}
