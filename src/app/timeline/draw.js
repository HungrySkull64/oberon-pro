'use strict';
// Draws the timeline: tracks, ruler, clips with their waveforms and
// transitions, and the playhead.
const RULER_H = 26;
const WAVE_PER_SECOND = 100;

const lanesEl = $('tl-lanes');
const scrollEl = $('tl-scroll');
const contentEl = $('tl-content');
const rulerEl = $('tl-ruler');
const playheadEl = $('tl-playhead');

const xOf = (t) => t * tl.zoom;
const tOf = (x) => Math.max(0, x / tl.zoom);

function renderRuler() {
  rulerEl.replaceChildren();
  const width = Math.max(scrollEl.clientWidth, xOf(tlDuration() + 30));
  contentEl.style.width = `${width}px`;
  // A label roughly every 90 px, at a round number of seconds (or frames).
  // At 29.97 fps a second of timecode is 30 frames, so a little over a second.
  const second = Math.round(project.fps) / project.fps;
  const seconds = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].map((s) => s * second);
  const steps = [...[1, 5, 10].map((n) => n / project.fps), ...seconds];
  const step = steps.find((s) => s * tl.zoom >= 90) || 600 * second;
  const first = Math.floor(tOf(scrollEl.scrollLeft) / step) * step;
  const last = tOf(scrollEl.scrollLeft + scrollEl.clientWidth) + step;
  for (let t = first; t <= last; t += step) {
    const tick = make('span');
    tick.style.left = `${xOf(t)}px`;
    tick.textContent = step < 1 ? timecode(t, project.fps).slice(3) : timecode(t, project.fps).slice(3, 8);
    rulerEl.append(tick);
  }
  renderMarks();
  renderReady();
  for (const t of tl.markers) {
    const mk = make('div', 'tl-marker');
    mk.style.left = `${xOf(t)}px`;
    rulerEl.append(mk);
  }
}

function clipClasses(c) {
  const is = {
    selected: tl.selected.has(c.id),
    still: isStill(c.m),
    made: isMade(c),
    sequence: isSequence(c.m),
    disabled: c.disabled,
    missing: c.m.missing,
  };
  return ['tl-clip', trackKind(c.track), ...Object.keys(is).filter((name) => is[name])].join(' ');
}

const TINY_CLIP_PX = 24; // narrower than this, a clip is drawn as a bare sliver

function renderClips() {
  for (const lane of lanesEl.children) lane.replaceChildren();
  for (const c of tl.clips) {
    const lane = lanesEl.querySelector(`[data-track="${c.track}"]`);
    const el = make('div', clipClasses(c));
    el.style.left = `${xOf(c.start)}px`;
    const w = Math.max(2, xOf(clipLen(c)));
    el.style.width = `${w}px`;
    // Its padding would otherwise make a short clip look longer than it is.
    if (w < TINY_CLIP_PX) el.classList.add('tiny');
    el.dataset.id = c.id;
    if (c.m.peaks && c.use !== 'video') el.append(waveCanvas(c, w));
    const name = make('span', 'name', clipName(c));
    el.append(name);
    if (playsOtherwise(c)) el.append(make('span', 'speed-mark', speedLabel(c)));
    if (addedEffects(c).length) el.append(make('span', 'fx-mark', 'fx'));
    el.append(...keyMarks(c));
    el.append(...transitionTabs(c));
    lane.append(el);
  }
  findBlendTempos();
  renderRoom();
}

// Draws a clip's sound as a waveform, scaled by its volume.
function waveCanvas(c, w) {
  const cv = make('canvas', 'wave');
  const audio = trackKind(c.track) === 'audio';
  const h = trackById(c.track).h - 10;
  const width = Math.min(Math.ceil(w), 8000);
  cv.width = width;
  cv.height = h;
  cv.style.width = `${w}px`; // a very long one is drawn smaller and stretched
  const g = cv.getContext('2d');
  g.fillStyle = audio ? 'rgba(62, 230, 200, .6)' : 'rgba(232, 232, 242, .25)';
  const p = c.m.peaks;
  const mid = audio ? h / 2 : h - 2;
  const amp = audio ? h / 2 - 2 : h / 2.4;
  const at = (x) => mediaTime(c, c.start + (x / width) * clipLen(c));
  for (let x = 0; x < width; x++) {
    const [t0, t1] = rising(at(x), at(x + 1));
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
  followCaptions();
}

function renderTools() {
  for (const name of Object.keys(TOOLS)) showPressed($(`tool-${name}`), tl.tool === name);
  showPressed($('t-link'), tl.linked);
  const sel = selectedClips();
  const linked = sel.some((c) => c.link);
  $('t-unlink').textContent = linked || sel.length !== 2 ? 'Unlink' : 'Link';
  $('t-unlink').disabled = !linked && !(sel.length === 2 && sel[0].m === sel[1].m);
  lanesEl.style.cursor = TOOLS[tl.tool].cursor;
}

function renderTimeline() {
  lookAgain();
  renderTracks();
  renderRuler();
  renderClips();
  renderPlayhead();
  renderTools();
  $('t-undo').disabled = !tl.undo.length;
  $('t-redo').disabled = !tl.redo.length;
  renderCaptions();
  renderMixer();
}

document.documentElement.style.setProperty('--ruler-h', `${RULER_H}px`);
