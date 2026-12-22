'use strict';
// Sorts layers into what is drawn as one, and what cuts it (test/shapes.test.js).
// No page elements here; fx/layers.js draws them.

// Are these two clips changing over into one another?
const joined = (a, b) =>
  !!b &&
  a.clip?.track === b.clip?.track &&
  (a.transitions || []).some((tr) => !tr.alone && !tr.arriving) &&
  (b.transitions || []).some((tr) => !tr.alone && tr.arriving);

// layers, bottom first, become [{ layers, cutters: [{ use, layers }] }]. The `layers` of
// each are clips changing over into one another, or just one. Cutters are the text and
// shapes right above that clip or cut a hole in it; with nothing below them, they do nothing.
function stacksOf(layers) {
  const stacks = [];
  let last = null; // what the next layer may be joined to
  layers.forEach((l, i) => {
    const use = isMade(l.clip) ? madeUse(l.clip, l.t) : 'show';
    if (i && last?.use === use && joined(layers[i - 1], l)) {
      last.layers.push(l);
      return;
    }
    last = { use, layers: [l] };
    if (use === 'show') stacks.push({ layers: last.layers, cutters: [] });
    else stacks[stacks.length - 1]?.cutters.push(last);
  });
  return stacks;
}
