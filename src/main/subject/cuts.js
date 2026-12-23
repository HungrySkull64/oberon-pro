'use strict';
// Notices where a video cuts to another shot. Only sums here (test/subject-watch.test.js).

const CELLS = 24; // the picture is compared as CELLS x CELLS averages
const DOTS = 4; // pixels looked at in a cell, each way
const LEAST = 16; // of 255: how much the averages change at a cut, at least,
const JUMP = 2.5; // and how many times more than between the frames before it

// A picture (red, green and blue, `size` x `size`) as a few average colors.
function colorsOf(picture, size) {
  const out = new Float32Array(CELLS * CELLS * 3);
  const step = size / (CELLS * DOTS);
  for (let y = 0; y < CELLS * DOTS; y++)
    for (let x = 0; x < CELLS * DOTS; x++) {
      const from = 3 * (Math.floor((y + 0.5) * step) * size + Math.floor((x + 0.5) * step));
      const to = 3 * (Math.floor(y / DOTS) * CELLS + Math.floor(x / DOTS));
      for (let c = 0; c < 3; c++) out[to + c] += picture[from + c] / DOTS ** 2;
    }
  return out;
}

// Gives (colors) -> does this frame start another shot? Ask it about every frame in turn.
function cutFinder() {
  let last = null;
  let usual = 0; // how much changes from frame to frame in this shot, of late
  return (colors) => {
    if (!last) {
      last = colors;
      return false;
    }
    const change = colors.reduce((sum, v, i) => sum + Math.abs(v - last[i]), 0) / colors.length;
    last = colors;
    const cut = change > LEAST && change > usual * JUMP;
    usual = cut ? 0 : Math.max(change, usual * 0.7);
    return cut;
  };
}

module.exports = { CELLS, colorsOf, cutFinder };
