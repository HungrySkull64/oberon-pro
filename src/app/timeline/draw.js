'use strict';
// Draws the timeline: tracks, ruler, the clips in sight and the playhead.
const RULER_H = 26;

const lanesEl = $('tl-lanes');
const scrollEl = $('tl-scroll');
const contentEl = $('tl-content');
const rulerEl = $('tl-ruler');
const playheadEl = $('tl-playhead');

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
let drawn = null; // the stretch of the timeline whose clips are drawn (in-sight.js)
let drawnSharp = 0; // the screen's pixels in one of the window's, as they were drawn

function clipElement(c) {
  const el = make('div', clipClasses(c));
  const { left, width } = clipSpan(c);
  el.style.left = `${left}px`;
  el.style.width = `${width}px`;
  // Its padding would otherwise make a short clip look longer than it is.
  if (width < TINY_CLIP_PX) el.classList.add('tiny');
  if (waveRoom(c).top) el.classList.add('named');
  el.dataset.id = c.id;
  if (c.m.peaks && c.use !== 'video') el.append(waveCanvas(c, drawn), ...sideMarks(c));
  el.append(make('span', 'name', clipName(c)));
  if (playsOtherwise(c)) el.append(make('span', 'speed-mark', speedLabel(c)));
  if (addedEffects(c).length) el.append(make('span', 'fx-mark', 'fx'));
  el.append(...keyMarks(c), ...transitionTabs(c));
  return el;
}

// Puts the clips in sight, and a little beyond, on their tracks.
function drawClips() {
  drawn = stretchToDraw(scrollEl.scrollLeft, scrollEl.clientWidth);
  drawnSharp = window.devicePixelRatio;
  const lanes = new Map([...lanesEl.children].map((lane) => [lane.dataset.track, []]));
  withNeighbours(() => {
    for (const c of tl.clips) if (isInStretch(c, drawn)) lanes.get(c.track).push(clipElement(c));
  });
  // What else is on a track, like a recording being made, stays on top.
  for (const lane of lanesEl.children) lane.prepend(...lanes.get(lane.dataset.track));
  forgetWaves();
}

function renderClips() {
  for (const lane of lanesEl.children) lane.replaceChildren();
  drawClips();
  findBlendTempos();
  renderRoom();
}

// After scrolling, or when there is more room or another screen: draws the clips that came into sight.
function clipsMayShow() {
  const sharp = drawnSharp === window.devicePixelRatio;
  if (drawn && sharp && coversView(drawn, scrollEl.scrollLeft, scrollEl.clientWidth)) return;
  for (const el of lanesEl.querySelectorAll('.tl-clip')) el.remove();
  drawClips();
}

const drawnClip = (c) => lanesEl.querySelector(`.tl-clip[data-id="${c.id}"]`);

// Scrolls to a clip, which may be too far off to be drawn.
function scrollToClip(c) {
  if (trackKind(c.track) === 'video') putVideoAway(false);
  if (!drawnClip(c)) {
    scrollEl.scrollLeft = clipSpan(c).left;
    clipsMayShow();
  }
  drawnClip(c).scrollIntoView({ block: 'nearest', inline: 'nearest' });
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
