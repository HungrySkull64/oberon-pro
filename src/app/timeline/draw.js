'use strict';
// Draws the timeline: tracks, ruler, clips with their waveforms and
// transitions, and the playhead.
const TRACK_H = 54;
const RULER_H = 26;
const WAVE_PER_SECOND = 100;

const lanesEl = $('tl-lanes');
const scrollEl = $('tl-scroll');
const contentEl = $('tl-content');
const rulerEl = $('tl-ruler');
const playheadEl = $('tl-playhead');

const xOf = (t) => t * tl.zoom;
const tOf = (x) => Math.max(0, x / tl.zoom);

function buildTracks() {
  const heads = $('tl-heads');
  for (const t of TRACKS) {
    const h = document.createElement('div');
    h.className = `tl-head ${t.kind}`;
    h.textContent = t.id;
    heads.append(h);
    const lane = document.createElement('div');
    lane.className = `tl-lane ${t.kind}`;
    lane.dataset.track = t.id;
    lanesEl.append(lane);
  }
}

function renderRuler() {
  rulerEl.replaceChildren();
  const width = Math.max(scrollEl.clientWidth, xOf(tlDuration() + 30));
  contentEl.style.width = `${width}px`;
  // A label roughly every 90 px, at a round number of seconds (or frames).
  const steps = [1 / project.fps, 5 / project.fps, 10 / project.fps, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const step = steps.find((s) => s * tl.zoom >= 90) || 600;
  const first = Math.floor(tOf(scrollEl.scrollLeft) / step) * step;
  const last = tOf(scrollEl.scrollLeft + scrollEl.clientWidth) + step;
  for (let t = first; t <= last; t += step) {
    const tick = document.createElement('span');
    tick.style.left = `${xOf(t)}px`;
    tick.textContent = step < 1 ? timecode(t, project.fps).slice(3) : timecode(t, project.fps).slice(3, 8);
    rulerEl.append(tick);
  }
  // In/out range and markers.
  if (tl.markIn !== null || tl.markOut !== null) {
    const a = tl.markIn ?? 0;
    const b = tl.markOut ?? tlDuration();
    const r = document.createElement('div');
    r.className = 'tl-range';
    r.style.left = `${xOf(a)}px`;
    r.style.width = `${Math.max(1, xOf(b - a))}px`;
    rulerEl.append(r);
  }
  for (const t of tl.markers) {
    const mk = document.createElement('div');
    mk.className = 'tl-marker';
    mk.style.left = `${xOf(t)}px`;
    rulerEl.append(mk);
  }
}

function renderClips() {
  for (const lane of lanesEl.children) lane.replaceChildren();
  for (const c of tl.clips) {
    const lane = lanesEl.querySelector(`[data-track="${c.track}"]`);
    const el = document.createElement('div');
    el.className = `tl-clip ${trackKind(c.track)}${tl.selected.has(c.id) ? ' selected' : ''}${c.m.kind === 'image' ? ' still' : ''}${c.disabled ? ' disabled' : ''}${c.m.missing ? ' missing' : ''}`;
    el.style.left = `${xOf(c.start)}px`;
    const w = Math.max(2, xOf(clipLen(c)));
    el.style.width = `${w}px`;
    el.dataset.id = c.id;
    if (c.m.peaks && c.use !== 'video') el.append(waveCanvas(c, w));
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = c.m.name;
    el.append(name);
    if (c.effects.length) el.append(make('span', 'fx-mark', 'fx'), ...keyMarks(c));
    // Transitions: a slanted tab at each faded edge.
    if (c.tin > 0) el.append(transitionTab('in', c.tin, !!prevAdjacent(c)));
    if (c.tout > 0 && !nextAdjacent(c)) el.append(transitionTab('out', c.tout, false));
    lane.append(el);
  }
}

function transitionTab(side, dur, cross) {
  const t = document.createElement('div');
  t.className = `tl-trans ${side}${cross ? ' cross' : ''}`;
  t.style.width = `${xOf(cross ? dur / 2 : dur)}px`;
  t.title = `${cross ? 'Cross dissolve' : side === 'in' ? 'Fade in' : 'Fade out'} · ${dur.toFixed(2)} s`;
  return t;
}

// Draws a clip's sound as a waveform, scaled by its volume.
function waveCanvas(c, w) {
  const cv = document.createElement('canvas');
  cv.className = 'wave';
  const audio = trackKind(c.track) === 'audio';
  const h = TRACK_H - 10;
  const width = Math.min(Math.ceil(w), 8000);
  cv.width = width;
  cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = audio ? 'rgba(62, 230, 200, .6)' : 'rgba(232, 232, 242, .25)';
  const p = c.m.peaks;
  const mid = audio ? h / 2 : h - 2;
  const amp = audio ? h / 2 - 2 : h / 2.4;
  for (let x = 0; x < width; x++) {
    const t0 = c.in + (x / w) * clipLen(c);
    const t1 = c.in + ((x + 1) / w) * clipLen(c);
    let v = 0;
    for (let i = Math.floor(t0 * WAVE_PER_SECOND); i <= Math.floor(t1 * WAVE_PER_SECOND) && i < p.length; i++)
      v = Math.max(v, p[i] || 0);
    const y = Math.min(1, v * clipGain(c, t0)) * amp;
    if (audio) g.fillRect(x, mid - y, 1, Math.max(1, 2 * y));
    else g.fillRect(x, mid - y, 1, Math.max(1, y));
  }
  return cv;
}

function renderPlayhead() {
  playheadEl.style.left = `${xOf(tl.playhead)}px`;
  refreshAdjust();
}

function renderTools() {
  for (const name of Object.keys(TOOLS)) $(`tool-${name}`).classList.toggle('on', tl.tool === name);
  $('t-link').classList.toggle('on', tl.linked);
  lanesEl.style.cursor = TOOLS[tl.tool].cursor;
}

function renderTimeline() {
  renderRuler();
  renderClips();
  renderPlayhead();
  renderTools();
  $('t-undo').disabled = !tl.undo.length;
  $('t-redo').disabled = !tl.redo.length;
}

document.documentElement.style.setProperty('--track-h', `${TRACK_H}px`);
document.documentElement.style.setProperty('--ruler-h', `${RULER_H}px`);
