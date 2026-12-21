'use strict';
// Keys (Premiere Pro's defaults), dropping files from outside, the frame
// loop, then start-up.

$('import').addEventListener('click', importMedia);
$('mark-in').addEventListener('click', () => activeMode().markIn());
$('mark-out').addEventListener('click', () => activeMode().markOut());
$('do-insert').addEventListener('click', () => sourceToTimeline(true));
$('do-overwrite').addEventListener('click', () => sourceToTimeline(false));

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
  showPanel('media');
  dropIntoBin([...e.dataTransfer.files].map((f) => wc.pathForFile(f)).filter(Boolean), e.target);
});

// ---------- Keyboard ----------

let kHeld = false;
const viewerMode = () => activeMode();
const reverseHint = () => setStatusHint('Playing backwards (J) is coming soon. Hold K and tap J to step back a frame.');

// [keys, what it does, group, action]. Keys are written as Premiere shows them.
const KEYMAP = [
  ['V', 'Select tool', 'Tools', () => setTool('select')],
  ['C', 'Cut tool', 'Tools', () => setTool('cut')],
  ['A', 'Push tool (slide everything after)', 'Tools', () => setTool('push')],
  ['H', 'Fit the picture in the viewer', 'Tools', () => viewZoom.fit()],

  ['Space', 'Play / stop', 'Playback', () => viewerMode().toggle()],
  ['L', 'Play', 'Playback', () => (kHeld ? viewerMode().step(1) : viewerMode().play())],
  ['K', 'Stop (hold K and tap J or L to step)', 'Playback', () => viewerMode().pause()],
  ['J', 'Play backwards (coming soon)', 'Playback', () => (kHeld ? viewerMode().step(-1) : reverseHint())],
  ['←', 'Back one frame', 'Playback', () => viewerMode().step(-1)],
  ['→', 'Forward one frame', 'Playback', () => viewerMode().step(1)],
  ['Shift+←', 'Back five frames', 'Playback', () => viewerMode().step(-5)],
  ['Shift+→', 'Forward five frames', 'Playback', () => viewerMode().step(5)],
  ['↑', 'Previous edit point', 'Playback', () => goToEdit(-1)],
  ['↓', 'Next edit point', 'Playback', () => goToEdit(1)],
  ['Ctrl+←', 'Previous keyframe of the selected clip', 'Playback', () => goToKey(-1)],
  ['Ctrl+→', 'Next keyframe of the selected clip', 'Playback', () => goToKey(1)],
  ['Home', 'Go to start', 'Playback', () => viewerMode().seek(0)],
  ['End', 'Go to end', 'Playback', () => viewerMode().seek(viewerMode().duration())],

  ['I', 'Mark In', 'Marking', () => viewerMode().markIn()],
  ['O', 'Mark Out', 'Marking', () => viewerMode().markOut()],
  ['X', 'Mark clip', 'Marking', () => markClip()],
  ['Ctrl+Shift+X', 'Clear In and Out', 'Marking', () => viewerMode().clearMarks()],
  ['M', 'Add marker', 'Marking', () => toggleMarker()],

  [',', 'Insert (Source In-Out at the playhead)', 'Editing', () => sourceToTimeline(true)],
  ['.', 'Overwrite (Source In-Out at the playhead)', 'Editing', () => sourceToTimeline(false)],
  [';', 'Lift (remove In-Out, leave a gap)', 'Editing', () => liftExtract(false)],
  ["'", 'Extract (remove In-Out, close the gap)', 'Editing', () => liftExtract(true)],
  ['Q', 'Trim the start of this clip to the playhead, close the gap', 'Editing', () => rippleTrimToPlayhead(-1)],
  ['W', 'Trim the end of this clip to the playhead, close the gap', 'Editing', () => rippleTrimToPlayhead(1)],
  ['Ctrl+K', 'Add edit (cut) at playhead', 'Editing', () => splitAt(tl.playhead, false)],
  ['Ctrl+Shift+K', 'Add edit to all tracks', 'Editing', () => splitAt(tl.playhead, true)],
  ['Delete', 'Clear (leave a gap)', 'Editing', () => deleteSelected(false)],
  ['Backspace', 'Clear (leave a gap)', null, () => deleteSelected(false)],
  ['Shift+Delete', 'Delete and close the gap', 'Editing', () => deleteSelected(true)],
  ['Shift+Backspace', 'Delete and close the gap', null, () => deleteSelected(true)],
  ['Ctrl+D', 'Cross dissolve (default video transition)', 'Editing', () => addTransitions(['video'])],
  ['Ctrl+Shift+D', 'Constant power (default audio transition)', 'Editing', () => addTransitions(['audio'])],
  ['Shift+D', 'Default transitions on video and audio', 'Editing', () => addTransitions(['video', 'audio'])],
  ['Shift+E', 'Enable / disable clip', 'Editing', () => toggleEnable()],
  ['Alt+drag', 'Duplicate clip', 'Editing', null],
  ['Ctrl+drop', 'Drop from Media as an insert (pushes the rest right)', 'Editing', null],

  ['Ctrl+C', 'Copy', 'Clipboard', () => copySelected()],
  ['Ctrl+X', 'Cut', 'Clipboard', () => cutSelected()],
  ['Ctrl+V', 'Paste at playhead', 'Clipboard', () => paste()],
  ['Ctrl+Alt+V', 'Paste attributes (effects)', 'Clipboard', () => pasteAttributes()],
  ['Ctrl+A', 'Select all', 'Clipboard', () => { tl.selected = new Set(tl.clips.map((c) => c.id)); renderTimeline(); renderEffects(); }],
  ['Ctrl+Shift+A', 'Deselect all', 'Clipboard', () => { tl.selected.clear(); renderTimeline(); renderEffects(); }],
  ['Ctrl+Z', 'Undo', 'Clipboard', () => undo()],
  ['Ctrl+Shift+Z', 'Redo', 'Clipboard', () => redo()],
  ['Ctrl+Y', 'Redo', null, () => redo()],

  ['=', 'Zoom in', 'View', () => zoomBy(1.5)],
  ['-', 'Zoom out', 'View', () => zoomBy(1 / 1.5)],
  ['\\', 'Zoom to whole sequence', 'View', () => zoomFit()],
  ['S', 'Snapping on / off', 'View', () => toggleSnap()],
  ['Shift+1', 'Media panel', 'View', () => showPanel('media')],
  ['Shift+5', 'Adjust panel', 'View', () => showPanel('fx')],
  ['Shift+7', 'Effects panel', 'View', () => showPanel('effects')],
  ['`', 'Fill the window with the panel under the mouse', 'View', () => fillWindow(layout.full || panelUnderMouse)],
  ['Shift+2', 'Source viewer', 'View', () => setMode('source')],
  ['Shift+4', 'Timeline viewer', 'View', () => setMode('timeline')],
  ['Ctrl+I', 'Import media', 'View', () => importMedia()],
  ['Ctrl+M', 'Export', 'View', () => openExport()],
  ['?', 'Show this list', 'View', () => toggleSheet()],
  ['Escape', 'Deselect / close', null, () => { if (!$('sheet').hidden) toggleSheet(); else { tl.selected.clear(); renderTimeline(); renderEffects(); } }],
];

// Turns a key press into the same words the KEYMAP uses.
const CODE_NAMES = {
  Space: 'Space', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Home: 'Home', End: 'End',
  Delete: 'Delete', Backspace: 'Backspace', Escape: 'Escape', Comma: ',', Period: '.', Semicolon: ';', Quote: "'",
  Equal: '=', Minus: '-', Backslash: '\\', NumpadAdd: '=', NumpadSubtract: '-', Backquote: '`',
};
function comboOf(e) {
  let key = CODE_NAMES[e.code];
  if (!key && /^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  if (!key && /^Digit\d$/.test(e.code)) key = e.code.slice(5);
  if (e.code === 'Slash' && e.shiftKey) return '?';
  if (!key) return null;
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${key}`;
}
const KEY_ACTIONS = new Map(KEYMAP.filter((k) => k[3]).map((k) => [k[0], k[3]]));

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
  if (e.code === 'KeyK' && !e.ctrlKey) kHeld = true;
  const combo = comboOf(e);
  const action = combo && KEY_ACTIONS.get(combo);
  if (!action) return;
  e.preventDefault();
  if (e.repeat && !['←', '→', 'Shift+←', 'Shift+→', '=', '-'].includes(combo)) return;
  action();
});
window.addEventListener('keyup', (e) => { if (e.code === 'KeyK') kHeld = false; });
window.addEventListener('blur', () => { kHeld = false; });

// The shortcut sheet (?).
function buildSheet() {
  const cols = $('sheet-cols');
  const groups = [...new Set(KEYMAP.map((k) => k[2]).filter(Boolean))];
  for (const g of groups) {
    const col = document.createElement('div');
    const h = document.createElement('h4');
    h.textContent = g;
    col.append(h);
    for (const [keys, what, group] of KEYMAP) {
      if (group !== g) continue;
      const row = document.createElement('div');
      row.className = 'sheet-row';
      const k = document.createElement('kbd');
      k.textContent = keys;
      const d = document.createElement('span');
      d.textContent = what;
      row.append(k, d);
      col.append(row);
    }
    cols.append(col);
  }
}
function toggleSheet() { $('sheet').hidden = !$('sheet').hidden; }
$('t-keys').addEventListener('click', toggleSheet);
$('sheet-close').addEventListener('click', toggleSheet);
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) toggleSheet(); });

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
  addMedia, dropIntoBin, binFolders, selectMedia, appendToTimeline, addClip, splitAt, deleteSelected, undo, redo, programSeek, media, tl, prog, src, view, setMode,
  project, openExport, startExport, exp,
  addTransitions, sourceToTimeline, liftExtract, rippleTrimToPlayhead, setTool, showPanel, layersAt, toggleSheet,
};
