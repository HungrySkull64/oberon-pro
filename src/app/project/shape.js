'use strict';
// The project's shape: landscape, vertical or square.
function useShape(preset) {
  project.preset = preset;
  Object.assign(project, PRESETS[preset]);
  $('preset').value = preset;
  $('format').textContent = `${project.w}×${project.h} · ${project.fps} fps`;
  programResize();
  guides.show();
  if (view.mode === 'timeline') view.modes.timeline.enter();
}

$('preset').addEventListener('change', (e) => useShape(e.target.value));
