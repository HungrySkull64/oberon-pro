'use strict';
// The Color space (panels/spaces.js): going into it, and what follows its Color panel.

const gradeShowing = () => dockFind(layout.tree, 'grade')?.active === 'grade';

function toggleColorSpace() {
  toggleSpace('Color');
  if (view.mode === 'source') setMode('timeline');
  // The timeline is lower in there: keep the track being worked on in sight.
  const c = gradedClip() || selectedClips()[0];
  if (c)
    requestAnimationFrame(() =>
      lanesEl.querySelector(`[data-track="${c.track}"]`)?.scrollIntoView({ block: 'nearest' }),
    );
}

let gradeWasShowing = false;

// Called whenever the layout is drawn: the Color panel has nothing in it while it is out
// of sight.
function showColorSpace() {
  if (gradeWasShowing !== gradeShowing()) {
    gradeWasShowing = gradeShowing();
    renderEffects();
  }
  if (!gradeShowing()) {
    sampler.close();
    if (compare.on) compare.toggle(false);
  }
}

$('color-btn').addEventListener('click', () => {
  $('color-btn').blur();
  toggleColorSpace();
});
