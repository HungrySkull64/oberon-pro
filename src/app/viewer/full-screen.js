'use strict';
// The preview over the whole screen, with its buttons and every shortcut still
// working. Escape or F goes back to the panels as they were.
let panelBefore = null; // the panel that filled the window before, if any

function toggleFullScreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => setStatusHint('Full screen is not available here'));
}

document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) {
    panelBefore = layout.full;
    layout.full = 'viewer';
  } else layout.full = panelBefore;
  renderLayout();
});
