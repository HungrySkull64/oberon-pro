'use strict';
// Runs last: the loop that keeps the viewer going, and drawing everything for
// the first time.

// One loop drives whichever viewer is active; a timer keeps sound fed even
// when the window is in the background and animation frames slow down.
function frameLoop() {
  requestAnimationFrame(frameLoop);
  activeMode().tick();
}

// Hooked up here because the window can change size while the scripts are still
// loading, and these need all of them.
window.addEventListener('resize', () => {
  viewZoom.apply();
  renderRuler();
  pinRuler(); // moving a panel resets its scrolling, and doesn't always tell
  renderRoom();
  looksPanel.due();
  showColorSpace();
  renderMixer();
  loudnessPanel.draw();
  renderCaptions();
});
new ResizeObserver(showOnPicture).observe($('frame'));
for (const el of [tlBody, scrollEl]) new ResizeObserver(roomChanged).observe(el);

function startEditor() {
  requestAnimationFrame(frameLoop);
  setInterval(() => {
    if (document.hidden) activeMode().tick();
  }, 50);

  buildSheet();
  buildLooks();
  measureSequences();
  renderSequences();
  renderTimeline();
  renderEffects();
  view.modes.timeline.enter();

  const info = ob.engineInfo();
  document.title = `Oberon Pro ${ob.appVersion}`;
  setStatus(
    info.error
      ? `Engine not loaded: run "npm run engine" (${info.error})`
      : `Oberon Pro ${ob.appVersion} · Engine ${info.version}`,
  );

  startWork();
}

// The same page also runs hidden, to export while the person keeps editing.
if (ob.background.isHelper) runHelper();
else startEditor();

// For the walkthrough (test/app/), which can't see the scripts' own names.
window.__oberon = {
  work,
  openProject,
  addMedia,
  binFolders,
  addClip,
  clipLen,
  media,
  tl,
  TRACKS,
  sequences,
  stage,
  layersAt,
  placeDropped,
  dropMedia,
  src,
  view,
  project,
  showPanel,
  openSoundPanel,
  roomX,
  wordsKnown,
  watching,
  looking,
};
