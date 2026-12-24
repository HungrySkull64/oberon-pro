'use strict';
// Dragging in the media bin: into folders, out to the timeline, and files
// dropped anywhere on the window from the computer.

// The folder a drop on this element goes to: a folder row, the folder of a
// clip's row, or the top level.
function dropFolderAt(el) {
  const x = binThingAt(el);
  if (!x) return null;
  return isFolder(x) ? x.id : x.folder;
}

function markDropFolder(id) {
  for (const li of binList.children)
    li.classList.toggle('drop', id !== null && isFolder(li.binThing) && li.binThing.id === id);
}

binList.addEventListener('dragstart', (e) => {
  const x = binThingAt(e.target);
  if (!x) return;
  bin.dragging = bin.picked.has(x) ? [...bin.picked] : [x];
  // The timeline takes the clip under the pointer.
  if (!isFolder(x)) e.dataTransfer.setData(MEDIA_DRAG, String(binItems().indexOf(x)));
  else e.dataTransfer.setData('application/x-oberon-folder', String(x.id));
  e.dataTransfer.effectAllowed = 'copyMove';
});

binList.addEventListener('dragend', () => {
  bin.dragging = null;
  markDropFolder(null);
});

$('bin').addEventListener('dragover', (e) => {
  const fromComputer = e.dataTransfer.types.includes('Files');
  if (!bin.dragging && !fromComputer) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = bin.dragging ? 'move' : 'copy';
  markDropFolder(dropFolderAt(e.target));
});

$('bin').addEventListener('dragleave', (e) => {
  if (!$('bin').contains(e.relatedTarget)) markDropFolder(null);
});

$('bin').addEventListener('drop', (e) => {
  markDropFolder(null);
  if (!bin.dragging) return; // files from the computer: see below
  e.preventDefault();
  binMove(binFolders, bin.dragging, dropFolderAt(e.target));
  bin.dragging = null;
  renderBin();
});

// ---------- Files from the computer ----------

// Files dragged in from Explorer land in the media bin.
let dragDepth = 0;

const fromOutside = (e) => e.dataTransfer && e.dataTransfer.types.includes('Files');
window.addEventListener('dragenter', (e) => {
  if (!fromOutside(e)) return;
  e.preventDefault();
  dragDepth++;
  $('bin').classList.add('dragging');
});
window.addEventListener('dragleave', (e) => {
  if (!fromOutside(e)) return;
  if (--dragDepth <= 0) {
    dragDepth = 0;
    $('bin').classList.remove('dragging');
  }
});
window.addEventListener('dragover', (e) => {
  if (fromOutside(e)) e.preventDefault();
});

window.addEventListener('drop', (e) => {
  if (!fromOutside(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $('bin').classList.remove('dragging');
  showPanel('media');
  const paths = [...e.dataTransfer.files].map((f) => ob.pathForFile(f)).filter(Boolean);
  const dropped = paths.find((p) => /\.(oberon|wavecut)$/i.test(p));
  if (dropped) openProject(dropped);
  else dropIntoBin(paths, e.target);
});
