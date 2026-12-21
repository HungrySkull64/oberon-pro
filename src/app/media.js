'use strict';
// The media bin: importing files, keeping them in folders (see bin-tree.js),
// and handing them to the Source viewer (click) or the timeline (drag or
// double-click).

const media = []; // { path, name, kind, info, error, peaks, folder, thumb }
const binFolders = [];
let selectedMedia = -1;

const bin = {
  picked: new Set(), // the media items and folders selected
  last: null, // where a Shift+click range starts
  renaming: null,
  dragging: null, // what is being dragged, while a drag from the bin is on
};
const binList = $('bin-list');
const isFolder = (x) => binFolders.includes(x);

// ---------- Importing ----------

function addMedia(paths, folder = null) {
  for (const p of paths) {
    const kind = kindOf(p);
    if (!kind || media.some((m) => m.path === p)) continue;
    const m = { path: p, name: p.split(/[\\/]/).pop(), kind, info: null, error: null, folder };
    media.push(m);
    wc.probe(p).then((info) => {
      m.info = info;
      renderBin();
      makeThumb(m);
      // Waveform for anything with sound; the timeline redraws when it arrives.
      if (info.audio) wc.peaks(p, WAVE_PER_SECOND).then((peaks) => { m.peaks = peaks; renderClips(); }, () => {});
    }, (e) => { m.error = e.message; renderBin(); });
  }
  renderBin();
}

// Where new imports go: the one folder that's selected, or the top level.
function importFolder() {
  const [x] = bin.picked;
  return bin.picked.size === 1 && isFolder(x) ? x.id : null;
}
async function importMedia() {
  const folder = importFolder();
  addMedia(await wc.pickMedia(), folder);
}

// Files and folders dropped from the computer. A dropped folder becomes a bin
// folder, with its own folders inside.
async function dropIntoBin(paths, target) {
  const into = dropFolderAt(target);
  const add = (dir, parent) => {
    const f = binFolderNamed(binFolders, dir.name, parent);
    for (const d of dir.folders) add(d, f.id);
    addMedia(dir.files, f.id);
  };
  const files = [];
  for (const p of paths) {
    const dir = await wc.listFolder(p);
    if (!dir) files.push(p);
    else if (dir.files.length || dir.folders.length) add(dir, into);
    else setStatusHint(`No video, photos or audio in "${dir.name}"`);
  }
  addMedia(files, into);
}

// Small pictures for the list, made one at a time so importing stays quick.
let thumbQueue = Promise.resolve();
function makeThumb(m) {
  const v = m.info.video;
  if (!v || m.kind === 'audio') return;
  thumbQueue = thumbQueue.then(async () => {
    if (!media.includes(m)) return;
    const s = Math.min(80 / v.width, 48 / v.height);
    const even = (n) => Math.max(2, Math.round((n * s) / 2) * 2);
    const size = { w: even(v.width), h: even(v.height) };
    // A little way in, as many clips start on black.
    const at = m.kind === 'image' ? 0 : Math.floor(Math.min(1, (m.info.duration || 0) / 4) * mediaFps(m));
    const f = await makePlayer(m, size, { audio: false }).exactFrame(at);
    if (!f) return;
    const c = document.createElement('canvas');
    c.width = size.w;
    c.height = size.h;
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(f.data), size.w, size.h), 0, 0);
    m.thumb = c;
    renderBin();
  }).catch(() => { /* the plain icon stays */ });
}

// ---------- Drawing ----------

function renderBin() {
  if (bin.renaming) return; // don't pull the name box away; it redraws when done
  for (const x of bin.picked) if (!media.includes(x) && !isFolder(x)) bin.picked.delete(x);
  const scroll = binList.scrollTop;
  binList.replaceChildren(...binRows(binFolders, media).map(drawBinRow));
  binList.scrollTop = scroll;
  $('bin').classList.toggle('has-media', media.length + binFolders.length > 0);
  $('bin-sort').disabled = !media.some((m) => m.folder === null);
}

function drawBinRow({ folder, item, depth, count }) {
  const li = document.createElement('li');
  const x = folder || item;
  li.binThing = x;
  li.style.paddingLeft = `${8 + depth * 14}px`;
  li.classList.toggle('selected', bin.picked.has(x));
  const icon = document.createElement('span');
  icon.className = 'kind';
  const name = document.createElement('span');
  name.className = 'bin-name';
  name.textContent = x.name;
  const meta = document.createElement('span');
  meta.className = 'meta';
  if (folder) {
    li.classList.add('folder');
    icon.textContent = folder.open ? '▾' : '▸';
    meta.textContent = count || '';
    li.title = 'Click to open or close · drag clips in · right-click for more';
    li.draggable = true;
  } else {
    if (item.thumb) icon.append(item.thumb); else icon.textContent = { video: '▣', audio: '♪', image: '◩' }[item.kind];
    if (item.error) {
      li.classList.add('bad');
      meta.textContent = "can't read";
      li.title = item.error;
    } else {
      li.title = `${item.path}\nClick to preview · drag onto the timeline · double-click to add at the end`;
      if (!item.info) meta.textContent = '…';
      else if (item.kind === 'image') meta.textContent = 'still';
      else if (item.info.duration) meta.textContent = timecode(item.info.duration).slice(3, 8);
    }
    li.draggable = !!item.info;
  }
  li.append(icon, name, meta);
  return li;
}

const binThingAt = (el) => { const li = el.closest && el.closest('#bin-list li'); return li ? li.binThing : null; };

// Updates the highlight without redrawing, so a double-click still lands.
function showPicked() {
  for (const li of binList.children) li.classList.toggle('selected', bin.picked.has(li.binThing));
}

// ---------- Selecting ----------

function pickInBin(x, e) {
  if (e.shiftKey && bin.last) {
    const all = [...binList.children].map((li) => li.binThing);
    const [a, b] = [all.indexOf(bin.last), all.indexOf(x)].sort((p, q) => p - q);
    if (a >= 0) { bin.picked = new Set(all.slice(a, b + 1)); showPicked(); return false; }
  }
  bin.last = x;
  if (e.ctrlKey || e.metaKey) {
    if (!bin.picked.delete(x)) bin.picked.add(x);
    showPicked();
    return false;
  }
  bin.picked = new Set([x]);
  showPicked();
  return true;
}

binList.addEventListener('click', (e) => {
  if (e.target.closest('input')) return;
  const x = binThingAt(e.target);
  if (!x) { bin.picked.clear(); showPicked(); return; }
  if (!pickInBin(x, e)) return;
  if (isFolder(x)) { x.open = !x.open; renderBin(); } else selectMedia(media.indexOf(x));
});
binList.addEventListener('dblclick', (e) => {
  const x = binThingAt(e.target);
  if (x && !isFolder(x)) appendToTimeline(x);
});

function selectMedia(i) {
  selectedMedia = i;
  const m = media[i];
  bin.picked = new Set([m]);
  showPicked();
  if (m.error || !m.info) return;
  if (src.m === m && view.mode === 'source') return; // already open: keep its place
  try {
    openSource(m);
  } catch (e) {
    m.error = e.message;
    renderBin();
    setStatus(`Could not open ${m.name}: ${e.message}`);
  }
}

// ---------- Folders ----------

// Makes a folder and lets you name it. Clips given go straight in.
function newBinFolder(things = [], parent = importFolder()) {
  const f = binAddFolder(binFolders, 'New folder', parent);
  const up = binFolders.find((x) => x.id === parent);
  if (up) up.open = true;
  binMove(binFolders, things, f.id);
  bin.picked = new Set([f]);
  renderBin();
  renameBinFolder(f);
}

function renameBinFolder(f) {
  const li = [...binList.children].find((x) => x.binThing === f);
  if (!li) return;
  const box = document.createElement('input');
  box.className = 'bin-rename';
  box.value = f.name;
  box.maxLength = 80;
  bin.renaming = f;
  li.draggable = false;
  li.querySelector('.bin-name').replaceWith(box);
  li.scrollIntoView({ block: 'nearest' });
  box.focus();
  box.select();
  const done = (keep) => {
    if (bin.renaming !== f) return;
    bin.renaming = null;
    const name = box.value.trim();
    if (keep && name) f.name = binFreeName(binFolders, f.parent, name, f);
    renderBin();
    binList.focus();
  };
  box.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing here isn't a shortcut
    if (e.key === 'Enter') done(true);
    if (e.key === 'Escape') done(false);
  });
  box.addEventListener('blur', () => done(true));
}

// Takes things out of the bin. Files on disk are never touched, a folder's
// clips move up a level, and clips in use on the timeline stay.
function removeFromBin(things) {
  let used = 0;
  for (const f of things.filter(isFolder)) binDropFolder(binFolders, media, f);
  for (const m of things.filter((x) => media.includes(x))) {
    if (tl.clips.some((c) => c.m === m)) used++;
    else media.splice(media.indexOf(m), 1);
  }
  selectedMedia = -1;
  if (used) setStatusHint(`${used} clip${used > 1 ? 's are' : ' is'} on the timeline, so ${used > 1 ? 'they stay' : 'it stays'} in Media`);
  renderBin();
}

$('bin-new').addEventListener('click', () => newBinFolder());
$('bin-sort').addEventListener('click', () => { binSortByKind(binFolders, media); renderBin(); });

$('bin').addEventListener('contextmenu', (e) => {
  if (e.target.closest('input')) return;
  e.preventDefault();
  const x = binThingAt(e.target);
  if (!x) bin.picked.clear(); else if (!bin.picked.has(x)) bin.picked = new Set([x]);
  showPicked();
  const things = [...bin.picked];
  const items = [];
  if (x && isFolder(x) && things.length === 1) {
    items.push({ label: 'Rename', action: () => renameBinFolder(x) }, { label: 'New folder inside', action: () => newBinFolder([], x.id) });
  } else if (things.length) {
    items.push({ label: 'New folder with selection', action: () => newBinFolder(things, null) });
  } else {
    items.push({ label: 'New folder', action: () => newBinFolder([], null) }, { label: 'Import…', action: importMedia });
  }
  if (things.length) items.push({ label: 'Remove from Media', action: () => removeFromBin(things) });
  openMenu(e.clientX, e.clientY, items);
});

// Keys while the bin has focus; anything else goes on to the usual shortcuts.
binList.addEventListener('keydown', (e) => {
  const things = [...bin.picked];
  if ((e.key === 'Delete' || e.key === 'Backspace') && things.length) removeFromBin(things);
  else if (e.key === 'F2' && things.length === 1 && isFolder(things[0])) renameBinFolder(things[0]);
  else return;
  e.preventDefault();
  e.stopPropagation();
});

// ---------- Dragging ----------

// The folder a drop on this element goes to: a folder row, the folder of a
// clip's row, or the top level.
function dropFolderAt(el) {
  const x = binThingAt(el);
  if (!x) return null;
  return isFolder(x) ? x.id : x.folder;
}
function markDropFolder(id) {
  for (const li of binList.children) li.classList.toggle('drop', id !== null && isFolder(li.binThing) && li.binThing.id === id);
}

binList.addEventListener('dragstart', (e) => {
  const x = binThingAt(e.target);
  if (!x) return;
  bin.dragging = bin.picked.has(x) ? [...bin.picked] : [x];
  // The timeline takes the clip under the pointer.
  if (!isFolder(x)) e.dataTransfer.setData('application/x-wavecut-media', String(media.indexOf(x)));
  else e.dataTransfer.setData('application/x-wavecut-folder', String(x.id));
  e.dataTransfer.effectAllowed = 'copyMove';
});
binList.addEventListener('dragend', () => { bin.dragging = null; markDropFolder(null); });
$('bin').addEventListener('dragover', (e) => {
  const fromComputer = e.dataTransfer.types.includes('Files');
  if (!bin.dragging && !fromComputer) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = bin.dragging ? 'move' : 'copy';
  markDropFolder(dropFolderAt(e.target));
});
$('bin').addEventListener('dragleave', (e) => { if (!$('bin').contains(e.relatedTarget)) markDropFolder(null); });
$('bin').addEventListener('drop', (e) => {
  markDropFolder(null);
  if (!bin.dragging) return; // files from the computer: see input.js
  e.preventDefault();
  binMove(binFolders, bin.dragging, dropFolderAt(e.target));
  bin.dragging = null;
  renderBin();
});
