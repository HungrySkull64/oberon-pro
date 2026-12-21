'use strict';
// Runs last: the project's shape, the loop that keeps the viewer going, and
// drawing everything for the first time.
$('preset').addEventListener('change', (e) => {
  project.preset = e.target.value;
  Object.assign(project, PRESETS[project.preset]);
  $('format').textContent = `${project.w}×${project.h} · ${project.fps} fps`;
  programResize();
  if (view.mode === 'timeline') view.modes.timeline.enter();
});

// One loop drives whichever viewer is active; a timer keeps sound fed even
// when the window is in the background and animation frames slow down.
function frameLoop() {
  requestAnimationFrame(frameLoop);
  activeMode().tick();
}

requestAnimationFrame(frameLoop);

setInterval(() => {
  if (document.hidden) activeMode().tick();
}, 50);

buildTracks();
buildSheet();
renderTimeline();
renderEffects();
view.modes.timeline.enter();

const info = wc.engineInfo();
setStatus(info.error ? `Engine not loaded: run "npm run engine" (${info.error})` : `Engine ${info.version}`);

// For tests and debugging from the dev tools.
window.__wavecut = {
  addMedia,
  dropIntoBin,
  binFolders,
  selectMedia,
  appendToTimeline,
  addClip,
  splitAt,
  deleteSelected,
  undo,
  redo,
  programSeek,
  media,
  tl,
  prog,
  src,
  view,
  setMode,
  project,
  openExport,
  startExport,
  exp,
  addTransitions,
  sourceToTimeline,
  liftExtract,
  rippleTrimToPlayhead,
  setTool,
  showPanel,
  layersAt,
  toggleSheet,
};
