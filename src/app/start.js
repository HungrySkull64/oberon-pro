'use strict';
// Runs last: the loop that keeps the viewer going, and drawing everything for
// the first time.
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

buildSheet();
renderTimeline();
renderEffects();
view.modes.timeline.enter();

const info = wc.engineInfo();
document.title = `Wave Cut Pro ${wc.appVersion}`;
setStatus(
  info.error
    ? `Engine not loaded: run "npm run engine" (${info.error})`
    : `Wave Cut Pro ${wc.appVersion} · Engine ${info.version}`,
);

startWork();

// For tests and debugging from the dev tools.
window.__wavecut = {
  work,
  watchWork,
  openProject,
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
  TRACKS,
  placeDropped,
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
  openSoundPanel,
  room,
  roomX,
};
