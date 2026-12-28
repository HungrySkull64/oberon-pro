'use strict';
// A drawn area (loops.js) as the graphics card gets it: a picture as large as the clip's,
// white where the effect works, with its edge as soft as asked.

const SOFTEST = 0.12; // of the picture's height, at 100%

// How far a soft edge spreads, in shares of the height. Low settings go finer.
const spreadOf = (soft) => (Math.max(0, Math.min(100, soft)) / 100) ** 2 * SOFTEST;

// Puts a loop's line on a path. `place`: where a place on the picture goes.
function traceLoop(path, loop, shape, place) {
  loopCurves(loop, shape).forEach(([from, a, b, to], i) => {
    if (!i) path.moveTo(...place(from));
    path.bezierCurveTo(...place(a), ...place(b), ...place(to));
  });
  path.closePath();
}

// Loops drawn over one another add up. The holes the magic wand finds run the other way
// round than what they are in, which leaves them open.
function drawMask(cv, loops, soft) {
  const { width, height } = cv;
  const g = cv.getContext('2d');
  g.filter = 'none';
  g.fillStyle = '#000';
  g.fillRect(0, 0, width, height);
  const path = new Path2D();
  const place = ([x, y]) => [(x / 100) * width, (y / 100) * height];
  for (const loop of loops) traceLoop(path, pastEdges(loop), width / height, place);
  const spread = spreadOf(soft) * height;
  if (spread > 0.2) g.filter = `blur(${spread}px)`;
  g.fillStyle = '#fff';
  g.fill(path);
}

// What gpu.js needs to use one. `id` names it: the same mask always has the same one.
const areaMask = (text, soft) => ({ id: `${soft} ${text}`, draw: (cv) => drawMask(cv, readLoops(text), soft) });
