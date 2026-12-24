'use strict';
// The keyboard: every shortcut in one list, and the sheet that shows them.
let kHeld = false;

// [keys, what it does, group, action]. Keys are written as the sheet shows them.
const KEYMAP = [
  ['Ctrl+S', 'Save the project', 'Project', () => saveProject()],
  ['Ctrl+Shift+S', 'Save as a new file', 'Project', () => saveProject(true)],
  ['Ctrl+O', 'Open a project', 'Project', () => openProject()],
  ['Ctrl+Alt+N', 'New project', 'Project', () => newProject()],
  ['Ctrl+N', 'New sequence', 'Project', () => newSequence()],
  ['Shift+C', 'New social media clip: a sequence with a rough cut to start from', 'Project', () => openSocial()],

  ['V', 'Select tool', 'Tools', () => setTool('select')],
  ['C', 'Cut tool', 'Tools', () => setTool('cut')],
  ['A', 'Push tool (slide everything after)', 'Tools', () => setTool('push')],
  ['H', 'Fit the picture in the viewer', 'Tools', () => viewZoom.fit()],

  ['Space', 'Play / stop', 'Playback', () => activeMode().toggle()],
  [
    'L',
    'Play; press again for 1.5×, 2× and so on up to 5×',
    'Playback',
    () => (kHeld ? activeMode().step(1) : pressPlay(1)),
  ],
  ['K', 'Stop (hold K and tap J or L to step)', 'Playback', () => activeMode().pause()],
  ['J', 'Play backwards; press again to go faster', 'Playback', () => (kHeld ? activeMode().step(-1) : pressPlay(-1))],
  ['←', 'Back one frame', 'Playback', () => activeMode().step(-1)],
  ['→', 'Forward one frame', 'Playback', () => activeMode().step(1)],
  ['Shift+←', 'Back five frames', 'Playback', () => activeMode().step(-5)],
  ['Shift+→', 'Forward five frames', 'Playback', () => activeMode().step(5)],
  ['↑', 'Previous edit point', 'Playback', () => goToEdit(-1)],
  ['↓', 'Next edit point', 'Playback', () => goToEdit(1)],
  ['Ctrl+←', 'Previous keyframe of the selected clip', 'Playback', () => goToKey(-1)],
  ['Ctrl+→', 'Next keyframe of the selected clip', 'Playback', () => goToKey(1)],
  ['Home', 'Go to start', 'Playback', () => activeMode().seek(0)],
  ['End', 'Go to end', 'Playback', () => activeMode().seek(activeMode().duration())],

  ['I', 'Mark In', 'Marking', () => activeMode().markIn()],
  ['O', 'Mark Out', 'Marking', () => activeMode().markOut()],
  ['X', 'Mark clip', 'Marking', () => markClip()],
  ['Ctrl+Shift+X', 'Clear In and Out', 'Marking', () => activeMode().clearMarks()],
  ['M', 'Add marker', 'Marking', () => toggleMarker()],

  [',', 'Insert the clip picked in Media at the playhead', 'Editing', () => sourceToTimeline(true)],
  ['.', 'Overwrite with the clip picked in Media', 'Editing', () => sourceToTimeline(false)],
  [';', 'Lift (remove In-Out, leave a gap)', 'Editing', () => liftExtract(false)],
  ["'", 'Extract (remove In-Out, close the gap)', 'Editing', () => liftExtract(true)],
  ['Q', 'Trim the start of this clip to the playhead, close the gap', 'Editing', () => rippleTrimToPlayhead(-1)],
  ['W', 'Trim the end of this clip to the playhead, close the gap', 'Editing', () => rippleTrimToPlayhead(1)],
  ['T', 'Add text at the playhead', 'Editing', () => addText()],
  ['U', 'Add a shape at the playhead', 'Editing', () => openShapeMenu()],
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
  ['Ctrl+L', 'Link / unlink picture and sound', 'Editing', () => toggleLink()],
  ['Shift+N', 'Put the selected clips in a sequence of their own', 'Editing', () => sequenceFromSelection()],
  ['Ctrl+R', 'Speed of the selected clips', 'Editing', () => openSpeed()],
  ['Shift+R', 'Record your voice, camera or screen from the playhead on', 'Editing', () => openRecorder()],
  ['Shift+T', 'Touch up the selected clip', 'Editing', () => openTouchup()],
  ['Shift+I', 'Isolate a subject, a shape or text of the selected clip', 'Editing', () => openIsolateMenu()],
  ['Shift+V', 'Reframe: a vertical or square version that follows your subject', 'Editing', () => openReframeMenu()],
  ['Alt+click', 'Pick only the picture or only the sound of a linked clip', 'Editing', null],
  ['Alt+drag', 'Duplicate clip', 'Editing', null],
  ['Ctrl+drop', 'Drop from Media as an insert (pushes the rest right)', 'Editing', null],

  ['Ctrl+C', 'Copy', 'Clipboard', () => copySelected()],
  ['Ctrl+X', 'Cut', 'Clipboard', () => cutSelected()],
  ['Ctrl+V', 'Paste at playhead', 'Clipboard', () => paste()],
  ['Ctrl+Alt+V', 'Paste attributes (effects)', 'Clipboard', () => pasteAttributes()],
  [
    'Ctrl+A',
    'Select all',
    'Clipboard',
    () => {
      tl.selected = new Set(tl.clips.map((c) => c.id));
      selectionChanged();
    },
  ],
  [
    'Ctrl+Shift+A',
    'Deselect all',
    'Clipboard',
    () => {
      tl.selected.clear();
      tl.trans = null;
      selectionChanged();
    },
  ],
  ['Ctrl+Z', 'Undo', 'Clipboard', () => undo()],
  ['Ctrl+Shift+Z', 'Redo', 'Clipboard', () => redo()],
  ['Ctrl+Y', 'Redo', null, () => redo()],

  ['=', 'Zoom in', 'View', () => zoomBy(1.5)],
  ['-', 'Zoom out', 'View', () => zoomBy(1 / 1.5)],
  ['\\', 'Zoom to whole sequence', 'View', () => zoomFit()],
  ['S', 'Snapping on / off', 'View', () => toggleSnap()],
  ['Shift+S', 'Hear the sound while dragging the playhead, on / off', 'View', () => toggleScrubSound()],
  ['G', 'Color space, and back', 'View', () => toggleColorSpace()],
  ['D', 'Sound space, and back', 'View', () => toggleSoundSpace()],
  ['B', 'Compare with the picture before grading', 'View', () => compare.toggle()],
  ['Shift+1', 'Media panel', 'View', () => showPanel('media')],
  ['Shift+5', 'Adjust panel', 'View', () => showPanel('fx')],
  ['Shift+6', 'Sound panel, on the selected clip', 'View', () => openSoundPanel(selectedClips()[0])],
  ['Shift+8', 'Scopes panel', 'View', () => showPanel('scopes')],
  ['Shift+7', 'Effects panel', 'View', () => showPanel('effects')],
  ['Shift+9', 'Captions panel', 'View', () => showPanel('captions')],
  ['`', 'Fill the window with the panel under the mouse', 'View', () => fillWindow(layout.full || panelUnderMouse)],
  ['Shift+2', 'Look at the clip picked in Media', 'View', () => src.m && setMode('source')],
  ['Shift+4', 'Back to the edit', 'View', () => setMode('timeline')],
  ['F', 'Preview over the full screen', 'View', () => toggleFullScreen()],
  ['Ctrl+I', 'Import media', 'View', () => importMedia()],
  ['Ctrl+M', 'Export', 'View', () => openExport()],
  ['?', 'Show this list', 'View', () => toggleSheet()],
  [
    'Escape',
    'Deselect / close',
    null,
    () => {
      if (!$('sheet').hidden) toggleSheet();
      else if (sampler.now) sampler.close();
      else if (view.mode === 'source') setMode('timeline');
      else {
        tl.selected.clear();
        tl.trans = null;
        stripPick.id = null;
        selectionChanged();
      }
    },
  ],
];

// Turns a key press into the same words the KEYMAP uses.
const CODE_NAMES = {
  Space: 'Space',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Home: 'Home',
  End: 'End',
  Delete: 'Delete',
  Backspace: 'Backspace',
  Escape: 'Escape',
  Comma: ',',
  Period: '.',
  Semicolon: ';',
  Quote: "'",
  Equal: '=',
  Minus: '-',
  Backslash: '\\',
  NumpadAdd: '=',
  NumpadSubtract: '-',
  Backquote: '`',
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

// These also work while a box or slider has the keyboard.
const KEYS_ANYWHERE = new Set(['Ctrl+S', 'Ctrl+Shift+S', 'Ctrl+O']);

window.addEventListener('keydown', (e) => {
  if (['SELECT', 'INPUT', 'TEXTAREA'].includes(e.target.tagName) && !KEYS_ANYWHERE.has(comboOf(e))) return;
  if (e.code === 'KeyK' && !e.ctrlKey) kHeld = true;
  const combo = comboOf(e);
  const action = combo && KEY_ACTIONS.get(combo);
  if (!action) return;
  e.preventDefault();
  if (e.repeat && !['←', '→', 'Shift+←', 'Shift+→', '=', '-'].includes(combo)) return;
  action();
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyK') kHeld = false;
});
window.addEventListener('blur', () => {
  kHeld = false;
});

// ---------- The shortcut sheet (?) ----------

function buildSheet() {
  const cols = $('sheet-cols');
  const groups = [...new Set(KEYMAP.map((k) => k[2]).filter(Boolean))];
  for (const g of groups) {
    const col = make('div');
    const h = make('h4', '', g);
    col.append(h);
    for (const [keys, what, group] of KEYMAP) {
      if (group !== g) continue;
      const row = make('div', 'sheet-row');
      const k = make('kbd', '', keys);
      const d = make('span', '', what);
      row.append(k, d);
      col.append(row);
    }
    cols.append(col);
  }
}

function toggleSheet() {
  $('sheet').hidden = !$('sheet').hidden;
}
$('t-keys').addEventListener('click', toggleSheet);
$('sheet-close').addEventListener('click', toggleSheet);
$('sheet').addEventListener('click', (e) => {
  if (e.target === $('sheet')) toggleSheet();
});
