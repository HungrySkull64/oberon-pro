'use strict';
// Keys, dropping files from outside, the frame loop, then start-up.

$('import').addEventListener('click', importMedia);

// Files dragged in from Explorer land in the media bin.
let dragDepth = 0;
const fromOutside = (e) => e.dataTransfer && e.dataTransfer.types.includes('Files');
window.addEventListener('dragenter', (e) => { if (!fromOutside(e)) return; e.preventDefault(); dragDepth++; $('bin').classList.add('dragging'); });
window.addEventListener('dragleave', (e) => { if (!fromOutside(e)) return; if (--dragDepth <= 0) { dragDepth = 0; $('bin').classList.remove('dragging'); } });
window.addEventListener('dragover', (e) => { if (fromOutside(e)) e.preventDefault(); });
window.addEventListener('drop', (e) => {
  if (!fromOutside(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $('bin').classList.remove('dragging');
  addMedia([...e.dataTransfer.files].map((f) => wc.pathForFile(f)).filter(Boolean));
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
  const k = e.key;
  const ctrl = e.ctrlKey || e.metaKey;
  const m = activeMode();
  if (k === ' ') { e.preventDefault(); m.toggle(); } else if (k === 'k' && !ctrl) m.pause();
  else if (k === 'l') m.play();
  else if (k === 'ArrowLeft') { e.preventDefault(); m.step(e.shiftKey ? -Math.round(m.fps()) : -1); } else if (k === 'ArrowRight') { e.preventDefault(); m.step(e.shiftKey ? Math.round(m.fps()) : 1); } else if (k === 'Home') m.seek(0);
  else if (k === 'End') m.seek(m.duration());
  else if (ctrl && k.toLowerCase() === 'i') { e.preventDefault(); importMedia(); } else if (ctrl && k.toLowerCase() === 'k') { e.preventDefault(); splitAt(tl.playhead, tl.selected.size > 0); } else if (ctrl && k.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); } else if (ctrl && (k.toLowerCase() === 'y' || (k.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); } else if (ctrl && k.toLowerCase() === 'a') { e.preventDefault(); tl.selected = new Set(tl.clips.map((c) => c.id)); renderTimeline(); } else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); deleteSelected(e.shiftKey); } else if (k === 's' && !ctrl) toggleSnap();
  else if (k === 'e' && !ctrl && selectedMedia >= 0) appendToTimeline(media[selectedMedia]);
  else if (k === '=' || k === '+') zoomBy(1.5);
  else if (k === '-') zoomBy(1 / 1.5);
  else if (k === '\\') zoomFit();
  else if (k === 'Escape') { tl.selected.clear(); renderTimeline(); }
});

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
renderTimeline();
view.modes.timeline.enter();

const info = wc.engineInfo();
setStatus(info.error ? `Engine not loaded: run "npm run engine" (${info.error})` : `Engine ${info.version}`);

// For tests and debugging from the dev tools.
window.__wavecut = { addMedia, selectMedia, appendToTimeline, addClip, splitAt, deleteSelected, undo, redo, programSeek, media, tl, prog, src, view, setMode };
