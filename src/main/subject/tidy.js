'use strict';
// Tidies what the model outlines: crumbs of background a little way off are dropped, and
// pinholes in the subject are filled. Only sums (test/subject-tidy.test.js). An outline is
// SIDE x SIDE numbers here, above 0 inside the subject.
const { SIDE } = require('./outline');

const CRUMB = { cells: 60, share: 0.04 }; // smaller than both of these; the share is of the
const PINHOLE = { cells: 40, share: 0.015 }; // whole subject

// The areas of the outline that are all inside or all outside, as
// { inside, cells, atEdge }; atEdge: it reaches the picture's edge.
function areasOf(outline) {
  const seen = new Uint8Array(outline.length);
  const areas = [];
  for (let start = 0; start < outline.length; start++) {
    if (seen[start]) continue;
    const inside = outline[start] > 0;
    const cells = [start];
    let atEdge = false;
    const visit = (i) => {
      if (seen[i] || outline[i] > 0 !== inside) return;
      seen[i] = 1;
      cells.push(i);
    };
    seen[start] = 1;
    for (let n = 0; n < cells.length; n++) {
      const i = cells[n];
      const x = i % SIDE;
      if (x > 0) visit(i - 1);
      if (x < SIDE - 1) visit(i + 1);
      if (i >= SIDE) visit(i - SIDE);
      if (i < outline.length - SIDE) visit(i + SIDE);
      atEdge ||= x === 0 || x === SIDE - 1 || i < SIDE || i >= outline.length - SIDE;
    }
    areas.push({ inside, cells, atEdge });
  }
  return areas;
}

// The outline without crumbs and pinholes. What was clicked, [[x, y, kind]] with 0 for not
// and 1 for on the subject, stays as it is.
function tidy(outline, points = []) {
  const areas = areasOf(outline);
  const size = outline.reduce((n, v) => n + (v > 0), 0);
  const small = ({ cells }, most) => cells.length < most.cells && cells.length < size * most.share;
  const clicked = new Set(points.map(([x, y]) => Math.floor(y * SIDE) * SIDE + Math.floor(x * SIDE)));
  const out = Float32Array.from(outline);
  for (const area of areas) {
    const goes = area.inside ? small(area, CRUMB) : !area.atEdge && small(area, PINHOLE);
    if (!goes || area.cells.some((i) => clicked.has(i))) continue;
    for (const i of area.cells) out[i] = -out[i];
  }
  return out;
}

module.exports = { tidy };
