'use strict';
// The Color space: a layout of its own for grading, one press away (G). Going in and out
// keeps both layouts as they were left.

const inColorSpace = () => layout.name === 'Color';
const gradeShowing = () => dockFind(layout.tree, 'grade')?.active === 'grade';

// Swaps the layout in use with the one set aside.
function toggleColorSpace() {
  const { aside, tree, name } = layout;
  const other = inColorSpace() ? 'Edit' : 'Color';
  const fits = aside && (aside.name === 'Color') === !inColorSpace();
  layout.aside = { tree: dockCopy(tree), name };
  if (fits) changeLayout(aside.tree, aside.name);
  else useLayout(other);
  if (view.mode === 'source') setMode('timeline');
  // The timeline is lower in there: keep the track being worked on in sight.
  const c = gradedClip() || selectedClips()[0];
  if (c)
    requestAnimationFrame(() =>
      lanesEl.querySelector(`[data-track="${c.track}"]`)?.scrollIntoView({ block: 'nearest' }),
    );
}

let gradeWasShowing = false;

// Called whenever the layout is drawn: the button in the top bar, and the Color panel,
// which has nothing in it while it is out of sight.
function showColorSpace() {
  if (gradeWasShowing !== gradeShowing()) {
    gradeWasShowing = gradeShowing();
    renderEffects();
  }
  const b = $('color-btn');
  b.classList.toggle('on', inColorSpace());
  b.setAttribute('aria-pressed', inColorSpace());
  if (!gradeShowing()) {
    sampler.close();
    if (compare.on) compare.toggle(false);
  }
}

$('color-btn').addEventListener('click', () => {
  $('color-btn').blur();
  toggleColorSpace();
});
