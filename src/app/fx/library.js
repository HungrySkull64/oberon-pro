'use strict';
// The Effects panel: every effect and transition, with a live picture of what
// it does. Drag one onto a clip, or double-click it for the selected clips.

const FX_DRAG = 'application/x-wavecut-effect';
const LIBRARY_TABS = [
  ['video', 'Video'],
  ['audio', 'Sound'],
  ['transition', 'Transitions'],
];
const library = { tab: 'video', find: '' };
let draggedFx = null; // what is being dragged: a drag's data can't be read until it is dropped

const libraryItems = () =>
  library.tab === 'transition'
    ? [
        ...TRANSITIONS.map((t) => ({
          kind: 'transition',
          type: t.type,
          name: t.name,
          about: t.about,
          group: t.own ? 'WaveCut Originals' : 'Between clips, or fades at the ends',
        })),
        ...SOUND_TRANSITIONS.map(({ type, name, about }) => ({
          kind: 'transition',
          sound: true,
          type,
          name,
          about,
          group: 'Between two sounds or songs',
        })),
      ]
    : EFFECTS.filter((e) => e.kind === library.tab).map((e) => ({
        kind: e.kind,
        type: e.type,
        name: e.name,
        about: e.about,
        group: e.group,
        words: e.words,
      }));

const tiles = new Map(); // kind/type -> tile, kept so thumbnails are drawn once

// One tile at a time moves, showing what its effect does (tile-moves.js).
const TILE_FRAME = 1000 / 40; // ms between pictures: enough to look smooth
let moving = null;
function playTile(el, cv, item) {
  if (calmMotion()) return;
  const mine = (moving = {});
  const t0 = performance.now();
  let last = -Infinity;
  const tick = (now) => {
    if (moving !== mine || !el.isConnected) {
      drawThumb(cv, item, null);
      return;
    }
    if (now - last >= TILE_FRAME) {
      last = now;
      drawThumb(cv, item, Math.max(0, now - t0) / 1000);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function stopTile() {
  moving = null;
}

function tileFor(item) {
  const key = `${item.sound ? 'sound-' : ''}${item.kind}/${item.type}`;
  if (tiles.has(key)) return tiles.get(key);
  const el = make('div', 'lib-tile');
  el.title = item.about;
  el.draggable = true;
  const cv = sized(THUMB.w, THUMB.h);
  el.append(cv, make('span', '', item.name));
  drawThumb(cv, item, null);
  el.addEventListener('dragstart', (e) => {
    stopTile();
    draggedFx = item;
    e.dataTransfer.setData(FX_DRAG, key);
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setDragImage(cv, 40, 24);
  });
  el.addEventListener('dragend', () => {
    draggedFx = null;
    markDrop(null);
  });
  el.addEventListener('dblclick', () => addFx(item));
  if (item.kind === 'audio') el.append(listenButton(item));
  el.addEventListener('pointerenter', () => playTile(el, cv, item));
  el.addEventListener('pointerleave', stopTile);
  tiles.set(key, el);
  return el;
}

function renderLibraryItems() {
  const list = $('fx-library').querySelector('.lib-list');
  const words = library.find.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (it) => {
    const text = `${it.name} ${it.about} ${it.group} ${it.words || ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  };
  const items = libraryItems().filter(matches);
  const groups = [...new Set(items.map((it) => it.group))];
  list.replaceChildren(
    ...groups.map((group) =>
      libraryGroup(
        group,
        items.filter((it) => it.group === group),
        words.length > 0,
      ),
    ),
  );
  if (!items.length) list.append(make('div', 'fx-empty', 'Nothing by that name here'));
  if (library.tab === 'audio') list.append(mixingHint());
}

function buildLibrary() {
  const box = $('fx-library');
  const find = make('input', 'lib-find');
  find.placeholder = 'Find an effect';
  sayAs(find, 'Find an effect');
  find.addEventListener('input', () => {
    library.find = find.value;
    renderLibraryItems();
  });
  find.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing here isn't a shortcut
    if (e.key === 'Escape') {
      find.value = library.find = '';
      renderLibraryItems();
      find.blur();
    }
  });
  const tabs = make('div', 'lib-tabs');
  for (const [id, name] of LIBRARY_TABS) {
    const b = showPressed(make('button', 'tool', name), library.tab === id);
    b.dataset.tab = id;
    b.addEventListener('click', () => showLibraryTab(id));
    tabs.append(b);
  }
  const head = make('div', 'lib-head');
  head.append(tabs, find);
  box.replaceChildren(head, make('div', 'lib-list'));
  renderLibraryItems();
}

buildLibrary();
