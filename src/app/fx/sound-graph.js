'use strict';
// The curve of a filter effect: how much it turns each pitch up or down, from deep
// on the left to high on the right, over what is playing now. Drag its points.

const GRAPH = { low: 20, high: 20000, db: 27, w: 480, h: 200 };
const graphX = (hz) => Math.log(hz / GRAPH.low) / Math.log(GRAPH.high / GRAPH.low);
const graphHz = (x) => GRAPH.low * Math.pow(GRAPH.high / GRAPH.low, x);
const graphY = (db) => 0.5 - Math.max(-1.2, Math.min(1.2, db / GRAPH.db)) / 2;

// Listens to the edit's sound for the shape of what is playing.
let soundShape = null;
function soundLevels() {
  if (!prog.playing || !prog.gain) return null;
  if (!soundShape) {
    const node = audioCtx.createAnalyser();
    node.fftSize = 4096;
    prog.gain.connect(node);
    soundShape = { node, levels: new Uint8Array(node.frequencyBinCount) };
  }
  soundShape.node.getByteFrequencyData(soundShape.levels);
  return soundShape.levels;
}

function soundGraph(c, e, def) {
  const box = make('div', 'fx-graph');
  const cv = sized(GRAPH.w, GRAPH.h);
  box.append(cv);
  const now = () => paramsAt(effectOf(c, e.id), adjustTime(c));
  const dots = def.points.map((pt) => graphDot(c, e, pt, box, now));
  box.append(...dots);
  box.show = () => {
    const p = now();
    drawGraph(cv.getContext('2d'), def.filters(p));
    dots.forEach((d) => d.show(p));
  };
  box.show();
  adjust.all.push(box);
  adjust.live.push(box);
  return box;
}

function drawGraph(g, filters) {
  const { w, h } = GRAPH;
  g.clearRect(0, 0, w, h);
  const levels = soundLevels();
  if (levels) {
    g.fillStyle = 'rgba(138, 138, 166, .28)';
    for (let x = 0; x < w; x += 4) {
      const up = levels[Math.round((graphHz(x / w) / (AUDIO_RATE / 2)) * levels.length)] / 255;
      g.fillRect(x, h - up * h, 3, up * h);
    }
  }
  g.fillStyle = '#24243a';
  g.fillRect(0, h / 2, w, 1);
  for (const hz of [100, 1000, 10000]) g.fillRect(graphX(hz) * w, 0, 1, h);
  const made = filters.filter(Boolean).map((f) => biquad(...f));
  g.beginPath();
  for (let x = 0; x <= w; x += 2) {
    const hz = graphHz(x / w);
    g.lineTo(x, graphY(made.reduce((db, f) => db + biquadDb(f, hz), 0)) * h);
  }
  g.strokeStyle = '#3ee6c8';
  g.lineWidth = 2.5;
  g.stroke();
  g.lineTo(w, h / 2);
  g.lineTo(0, h / 2);
  g.fillStyle = 'rgba(62, 230, 200, .12)';
  g.fill();
}

// A point: x and y name the controls it moves, w the one the mouse wheel changes.
function graphDot(c, e, pt, box, now) {
  const dot = make('div', 'fx-graph-dot');
  const param = (key) => effectParam(e.type, key);
  const isDb = pt.y && param(pt.y).unit === 'dB';
  dot.title = `${param(pt.y || pt.x).label}: drag${pt.w ? ', scroll to make it wider or narrower' : ''}`;
  dot.show = (p) => {
    const y = !pt.y ? 0.5 : isDb ? graphY(p[pt.y]) : 0.92 - alongOf(param(pt.y), p[pt.y]) * 0.84;
    dot.style.left = `${graphX(pt.x ? p[pt.x] : pt.at) * 100}%`;
    dot.style.top = `${y * 100}%`;
  };
  let from = null;
  dot.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    dot.setPointerCapture(ev.pointerId);
    from = { x: ev.clientX, y: ev.clientY, p: now(), moved: false };
  });
  dot.addEventListener('pointermove', (ev) => {
    if (!from) return;
    if (!from.moved) commit();
    from.moved = true;
    const r = box.getBoundingClientRect();
    const dx = (ev.clientX - from.x) / r.width;
    const dy = (ev.clientY - from.y) / r.height;
    const to = {};
    if (pt.x) to[pt.x] = graphHz(graphX(from.p[pt.x]) + dx);
    if (isDb) to[pt.y] = from.p[pt.y] - dy * 2 * GRAPH.db;
    else if (pt.y) to[pt.y] = valueAlong(param(pt.y), alongOf(param(pt.y), from.p[pt.y]) - dy / 0.84);
    changeLive(c, e.id, tidyValues(e.type, to));
  });
  const drop = () => {
    if (from && from.moved) lookChanged();
    from = null;
  };
  dot.addEventListener('pointerup', drop);
  dot.addEventListener('pointercancel', drop);
  dot.addEventListener(
    'wheel',
    (ev) => {
      if (!pt.w) return;
      ev.preventDefault();
      if (!dot.wheeling) commit();
      clearTimeout(dot.wheeling);
      dot.wheeling = setTimeout(lookChanged, 500); // one undo step for a run of turns
      changeLive(c, e.id, tidyValues(e.type, { [pt.w]: now()[pt.w] - Math.sign(ev.deltaY) * 6 }));
    },
    { passive: false },
  );
  return dot;
}

// Several controls' values, kept inside what each allows and without stray digits.
function tidyValues(type, values) {
  const tidy = ([key, v]) => {
    const p = effectParam(type, key);
    return [key, clampParam(p, tidyValue(p, v))];
  };
  return Object.fromEntries(Object.entries(values).map(tidy));
}
