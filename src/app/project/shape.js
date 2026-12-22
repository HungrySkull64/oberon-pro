'use strict';
// Puts the project's settings to use: shows them in the window, and changes them
// as one step that can be undone.
const rateLabel = (fps) => `${+fps.toFixed(3)} fps`;

// The viewer, the top bar and the guides catch up with `project`.
function showSettings() {
  $('preset').value = project.preset;
  $('format').textContent = `${project.w}×${project.h} · ${rateLabel(project.fps)}`;
  programResize();
  guides.show();
  if (view.mode === 'timeline') view.modes.timeline.enter();
}

// For undo: goes back to other settings, if they are other.
function useSettings(settings) {
  if (Object.keys(settings).every((k) => settings[k] === project[k])) return;
  Object.assign(project, settings);
  showSettings();
}

function changeSettings(change) {
  const next = readSettings({ ...project, ...change });
  if (Object.keys(next).every((k) => next[k] === project[k])) return;
  activeMode().pause();
  commit();
  const newFrames = next.rate !== project.rate;
  Object.assign(project, next);
  if (newFrames) {
    refitClips(tl.clips, project.fps);
    tl.markers = tl.markers.map(snapFrame);
    for (const mark of ['markIn', 'markOut']) if (tl[mark] !== null) tl[mark] = snapFrame(tl[mark]);
    tl.playhead = snapFrame(tl.playhead);
  }
  showSettings();
  timelineChanged();
}

// The quick choice in the top bar: another shape, just as sharp.
$('preset').addEventListener('change', (e) =>
  changeSettings(shapeSize(e.target.value, Math.min(project.w, project.h))),
);
