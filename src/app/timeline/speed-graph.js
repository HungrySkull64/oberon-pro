'use strict';
// The graph of a ramp in the Speed window: the clip from start to end, over its own
// pictures or its waveform, with a point for each place where the speed is set. Drag a
// point, or use the arrow keys; double-click to add one, Delete to take one away. It
// changes nothing itself: `changed(shape, picked)` gets the new shape (ramp.js).

const GRAPH_FILM = 8; // pictures behind it
const GRAPH_STEP = 0.02; // of the clip, or of the slider, for one press of an arrow key

const graph = {
  shape: [],
  picked: 0, // the point the slider changes
  changed: null,
  film: 0, // counts the clips shown, so that pictures of an earlier one are dropped
};

const pointX = (at) => `${at * 100}%`;
const pointY = (v) => 92 - speedAlong(v) * 84; // in percent; normal speed is in the middle

// Easy to land on the round ones.
const roundSpeed = (speed) => SPEED_PRESETS.find((x) => Math.abs(speed / x - 1) < 0.03) ?? goodSpeed(speed);

function showGraph(shape, picked) {
  Object.assign(graph, { shape, picked });
  const ramp = rampOver(shape, [0, 1]);
  const long = rampTime(ramp, 1) - rampTime(ramp, 0);
  const points = Array.from({ length: 201 }, (_, i) => rampAt(ramp, rampTime(ramp, 0) + (i / 200) * long));
  $('sp-line').setAttribute('points', points.map(({ s, v }) => `${s * 100},${pointY(v)}`).join(' '));
  const box = $('sp-points');
  while (box.children.length > shape.length) box.lastChild.remove();
  while (box.children.length < shape.length) box.append(graphPoint(box.children.length));
  shape.forEach((p, i) => placePoint(box.children[i], p, i === picked));
}

function placePoint(dot, { at, v }, isPicked) {
  Object.assign(dot.style, { left: pointX(at), top: `${pointY(v)}%` });
  dot.hidden = at < -1e-6 || at > 1 + 1e-6; // cut off, but still part of the ramp
  dot.classList.toggle('on', isPicked);
  dot.setAttribute('aria-valuenow', v);
  dot.setAttribute('aria-valuetext', `${speedText(v)} at ${Math.round(at * 100)}% of the clip`);
}

// Moves point i, never past the ones beside it or off the clip.
function movePoint(i, at, v) {
  const { shape } = graph;
  const least = i ? shape[i - 1].at + RAMP_GAP : 0;
  const most = i < shape.length - 1 ? shape[i + 1].at - RAMP_GAP : 1;
  const next = { at: Math.max(0, least, Math.min(1, most, at)), v };
  graph.changed(
    shape.map((p, n) => (n === i ? next : p)),
    i,
  );
}

function addPoint(at) {
  const { shape } = graph;
  if (shape.some((p) => Math.abs(p.at - at) < 2 * RAMP_GAP)) return;
  const ramp = rampOver(shape, [0, 1]);
  const next = { at, v: goodSpeed(rampAt(ramp, rampTime(ramp, at)).v) };
  const all = [...shape, next].sort((a, b) => a.at - b.at);
  graph.changed(all, all.indexOf(next));
}

function removePoint(i) {
  if (graph.shape.length <= 2) return;
  const left = graph.shape.filter((_, n) => n !== i);
  graph.changed(left, Math.min(i, left.length - 1));
  $('sp-points').children[graph.picked].focus();
}

const pickPoint = (i) => graph.picked !== i && graph.changed(graph.shape, i);

function graphPoint(i) {
  const dot = sayAs(make('div', 'sp-point'), `Point ${i + 1}`);
  const [least, most] = SPEED_RANGE;
  const is = { role: 'slider', tabindex: 0, 'aria-valuemin': least, 'aria-valuemax': most };
  for (const [name, value] of Object.entries(is)) dot.setAttribute(name, value);
  dot.title = 'Drag it: sideways for when, up or down for how fast · Delete takes it away';
  dot.addEventListener('focus', () => pickPoint(i));
  dot.addEventListener('keydown', (e) => pointKey(e, i));
  dot.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dot.setPointerCapture(e.pointerId);
    pickPoint(i);
  });
  dot.addEventListener('pointermove', (e) => {
    if (!dot.hasPointerCapture(e.pointerId) || !(e.movementX || e.movementY)) return;
    const { at, y } = placeInGraph(e);
    movePoint(i, at, roundSpeed(speedAt(Math.max(0, Math.min(1, (0.92 - y) / 0.84)))));
  });
  return dot;
}

function placeInGraph(e) {
  const r = $('sp-graph').getBoundingClientRect();
  return { at: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: (e.clientY - r.top) / r.height };
}

function pointKey(e, i) {
  const { at, v } = graph.shape[i];
  const faster = (by) => goodSpeed(speedAt(Math.max(0, Math.min(1, speedAlong(v) + by))));
  const keys = {
    ArrowLeft: () => movePoint(i, at - GRAPH_STEP, v),
    ArrowRight: () => movePoint(i, at + GRAPH_STEP, v),
    ArrowUp: () => movePoint(i, at, faster(GRAPH_STEP)),
    ArrowDown: () => movePoint(i, at, faster(-GRAPH_STEP)),
    Delete: () => removePoint(i),
    Backspace: () => removePoint(i),
  };
  if (!keys[e.key]) return;
  e.preventDefault();
  keys[e.key]();
}

$('sp-graph').addEventListener('dblclick', (e) => {
  if (!e.target.classList.contains('sp-point')) addPoint(placeInGraph(e).at);
});

// ---------- Behind it ----------

// Clip c's pictures, or its waveform, in the order they play.
async function showGraphClip(c) {
  const film = ++graph.film;
  const canvas = $('sp-film');
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (!c.m.info.video || c.use === 'audio') {
    drawGraphWave(g, c);
    return;
  }
  // Each is as high as the graph, and shows the middle of what it is too wide for.
  const { width, height } = c.m.info.video;
  const wide = canvas.width / GRAPH_FILM;
  const size = { w: evenSize(Math.max(wide, (canvas.height * width) / height)), h: canvas.height };
  const player = makePlayer(c.m, size, { audio: false });
  for (let i = 0; i < GRAPH_FILM; i++) {
    const t = graphMedia(c, (i + 0.5) / GRAPH_FILM);
    const f = await player.exactFrame(Math.floor(t * mediaFps(c.m))).catch(() => null);
    if (film !== graph.film) return;
    if (f) g.drawImage(frameCanvas(f, size), (size.w - wide) / 2, 0, wide, size.h, i * wide, 0, wide, size.h);
  }
}

// The place in the media this far into a clip, however fast it gets there.
const graphMedia = (c, at) => firstOf(c) + at * (lastOf(c) - firstOf(c));

function drawGraphWave(g, c) {
  const { width, height } = g.canvas;
  g.fillStyle = 'rgba(62, 230, 200, .35)';
  for (let x = 0; x < width; x++) {
    const [a, b] = rising(graphMedia(c, x / width), graphMedia(c, (x + 1) / width));
    const y = Math.min(1, peakBetween(c.m, a, b)) * (height / 2);
    g.fillRect(x, height / 2 - y, 1, Math.max(1, 2 * y));
  }
}
