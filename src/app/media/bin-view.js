'use strict';
// Draws the media bin and handles picking things in it. Its folders are plain
// data (bin-tree.js).
const binList = $('bin-list');

function renderBin() {
  if (bin.renaming) return; // don't pull the name box away; it redraws when done
  for (const x of bin.picked) if (!binItems().includes(x) && !isFolder(x)) bin.picked.delete(x);
  const scroll = binList.scrollTop;
  binList.replaceChildren(...binRows(binFolders, binItems()).map(drawBinRow));
  for (const li of binList.children) drawLightProgress(li, li.binThing);
  binList.scrollTop = scroll;
  $('bin').classList.toggle('has-media', binItems().length + binFolders.length > 0);
  showMissing();
  $('bin-sort').disabled = !media.some((m) => m.folder === null);
}

// Draws one thing's row again, as in a big project everything is read one after another.
function renderBinRow(x) {
  const li = [...binList.children].find((row) => row.binThing === x);
  if (!li || bin.renaming) return;
  const row = drawBinRow(li.binRow);
  drawLightProgress(row, x);
  li.replaceWith(row);
}

const KIND_NAMES = { video: 'Video', audio: 'Sound', image: 'Picture', sequence: 'Sequence' };

// What the sign before a name stands for.
function kindName(x) {
  if (isFolder(x)) return x.open ? 'Open folder' : 'Folder';
  return KIND_NAMES[x.kind];
}

function drawBinRow(row) {
  const { folder, item, depth, count } = row;
  const li = make('li');
  li.binRow = row;
  const x = folder || item;
  li.binThing = x;
  li.style.paddingLeft = `${8 + depth * 14}px`;
  li.setAttribute('role', 'option');
  markPicked(li);
  const icon = make('span', 'kind');
  const name = make('span', 'bin-name', x.name);
  const meta = make('span', 'meta');
  if (folder) {
    li.classList.add('folder');
    icon.textContent = folder.open ? '▾' : '▸';
    meta.textContent = count || '';
    li.title = 'Click to open or close · drag clips in · right-click for more';
    li.draggable = true;
  } else if (isSequence(item)) {
    icon.textContent = '▤';
    meta.textContent = item === stage.now ? 'open' : timecode(item.info?.duration).slice(3, 8);
    li.title = 'Double-click to open · drag onto the timeline to place it in the open sequence · right-click for more';
    li.draggable = true;
  } else {
    if (item.thumb) icon.append(item.thumb);
    else icon.textContent = { video: '▣', audio: '♪', image: '◩' }[item.kind];
    if (item.missing) {
      li.classList.add('bad');
      meta.textContent = 'missing';
      li.title = `Not found: ${item.path}\nRight-click to show where it is now`;
    } else if (item.error) {
      li.classList.add('bad');
      meta.textContent = "can't read";
      li.title = item.error;
    } else {
      li.title = `${item.path}\nClick to preview · drag onto the timeline · double-click to add at the end`;
      if (!item.info) meta.textContent = '…';
      else if (item.kind === 'image') meta.textContent = 'still';
      else if (item.info.duration) meta.textContent = timecode(item.info.duration).slice(3, 8);
    }
    li.draggable = !!item.info && !item.missing;
  }
  icon.setAttribute('role', 'img');
  sayAs(icon, kindName(x));
  li.append(icon, name, meta);
  return li;
}

// A line under a video that fills while its lighter copy is being made.
function drawLightProgress(li, m) {
  const making = !!m.light && m.light.made !== undefined;
  li.classList.toggle('lightening', making);
  if (!making) return;
  li.style.setProperty('--made', m.light.made);
  li.title = `Making a lighter copy to edit smoothly: ${Math.round(m.light.made * 100)}%. Exports use the original.`;
}

function showLightProgress(m) {
  const li = [...binList.children].find((x) => x.binThing === m);
  if (li) drawLightProgress(li, m);
}

const binThingAt = (el) => {
  const li = el.closest && el.closest('#bin-list li');
  return li ? li.binThing : null;
};

function markPicked(li) {
  const on = bin.picked.has(li.binThing);
  li.classList.toggle('selected', on);
  li.setAttribute('aria-selected', on);
}

// Updates the highlight without redrawing, so a double-click still lands.
function showPicked() {
  for (const li of binList.children) markPicked(li);
}

// ---------- Selecting ----------

function pickInBin(x, e) {
  if (e.shiftKey && bin.last) {
    const all = [...binList.children].map((li) => li.binThing);
    const [a, b] = [all.indexOf(bin.last), all.indexOf(x)].sort((p, q) => p - q);
    if (a >= 0) {
      bin.picked = new Set(all.slice(a, b + 1));
      showPicked();
      return false;
    }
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

function selectMedia(i) {
  const m = media[i];
  bin.picked = new Set([m]);
  showPicked();
  if (m.error || m.missing || !m.info) return;
  if (src.m === m && view.mode === 'source') return; // already open: keep its place
  try {
    openSource(m);
  } catch (e) {
    m.error = e.message;
    renderBin();
    setStatus(`Could not open ${m.name}: ${e.message}`);
  }
}

binList.addEventListener('click', (e) => {
  if (e.target.closest('input')) return;
  const x = binThingAt(e.target);
  if (!x) {
    bin.picked.clear();
    showPicked();
    return;
  }
  if (!pickInBin(x, e)) return;
  if (isFolder(x)) {
    x.open = !x.open;
    renderBin();
  } else if (!isSequence(x)) selectMedia(media.indexOf(x));
});

binList.addEventListener('dblclick', (e) => {
  const x = binThingAt(e.target);
  if (!x || isFolder(x)) return;
  if (isSequence(x)) showSequence(x);
  else appendToTimeline(x);
});
