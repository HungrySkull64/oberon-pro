'use strict';
// The Effects panel: every effect and transition, with a live picture of what
// it does. Drag one onto a clip, or double-click it for the selected clips.

const FX_DRAG = 'application/x-wavecut-effect';
const THUMB = { w: 192, h: 108 };
const LIBRARY_TABS = [['video', 'Video'], ['audio', 'Sound'], ['transition', 'Transitions']];
const library = { tab: 'video', find: '' };
let draggedFx = null; // what is being dragged: a drag's data can't be read until it is dropped

// ---------- Putting effects on clips ----------

const fxDef = (kind, type) => (kind === 'transition' ? TRANSITION_BY_TYPE : EFFECT_BY_TYPE).get(type);

// Why this can't go on that clip, or null if it can.
function fxRefusal(c, item) {
  if (item.kind === 'video' && trackKind(c.track) !== 'video') return `${fxDef(item.kind, item.type).name} works on pictures, not sound`;
  if (item.kind === 'audio' && !(c.m.info && c.m.info.audio)) return `${c.m.name} has no sound`;
  return null;
}

// end: which end of the clip a transition goes on ('tin' or 'tout'); both if not given.
function putOnClips(clips, item, end) {
  const ok = clips.filter((c) => !fxRefusal(c, item));
  if (!ok.length) { setStatusHint(clips.length ? fxRefusal(clips[0], item) : 'Select a clip on the timeline first'); return; }
  commit();
  const name = fxDef(item.kind, item.type).name;
  if (item.kind === 'transition') {
    for (const c of ok) for (const side of end ? [end] : ['tin', 'tout']) setTransition(c, side, trackKind(c.track) === 'audio' ? 'dissolve' : item.type);
    timelineChanged();
  } else {
    for (const c of ok) c.effects = withEffect(c.effects, makeEffect(item.type));
    lookChanged();
  }
  revealPanel('fx');
  if (item.kind !== 'transition') [...$('fx-body').querySelectorAll('.fx-card:not(.trans)')].pop()?.scrollIntoView({ block: 'nearest' });
  setStatusHint(`${name} added to ${ok.length > 1 ? `${ok.length} clips` : ok[0].m.name}`);
}

// The selected clips, or the top one under the playhead that can take it.
function clipsForFx(item) {
  const sel = tl.clips.filter((c) => tl.selected.has(c.id));
  if (sel.length) return sel;
  const t = tl.playhead;
  const under = TRACKS.map((tr) => tl.clips.find((c) => c.track === tr.id && c.start <= t + 1e-9 && clipEnd(c) > t + 1e-9)).filter((c) => c && !fxRefusal(c, item));
  if (under.length) { tl.selected = new Set([under[0].id]); return [under[0]]; }
  return [];
}

// ---------- Thumbnails ----------

const sized = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// Two small scenes to show effects on: a sunset over the sea, and a night one.
function sampleScene(night) {
  const { w, h } = THUMB;
  const cv = sized(w, h);
  const g = cv.getContext('2d');
  const fill = (stops, y0, y1) => { const s = g.createLinearGradient(0, y0, 0, y1); stops.forEach((c, i) => s.addColorStop(i / (stops.length - 1), c)); g.fillStyle = s; };
  fill(night ? ['#071226', '#14406b', '#2c9c9c'] : ['#3b3f86', '#d9737a', '#ffd08a'], 0, h * 0.62);
  g.fillRect(0, 0, w, h);
  g.fillStyle = night ? '#eef6ff' : '#fff3cf';
  g.beginPath();
  g.arc(w * (night ? 0.3 : 0.64), h * (night ? 0.26 : 0.42), h * (night ? 0.09 : 0.14), 0, 7);
  g.fill();
  const hills = (color, base, height, f) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 2) g.lineTo(x, h * base - Math.abs(Math.sin(x * f) + 0.5 * Math.sin(x * f * 2.3 + 1)) * h * height);
    g.lineTo(w, h);
    g.fill();
  };
  hills(night ? '#123a55' : '#8a4a78', 0.64, 0.15, 0.021);
  fill(night ? ['#1d6f7d', '#08182c'] : ['#e59a86', '#27356f'], h * 0.62, h);
  g.fillRect(0, h * 0.62, w, h * 0.38);
  g.strokeStyle = 'rgba(255, 255, 255, .35)';
  for (let i = 0; i < 7; i++) {
    const y = h * (0.67 + i * 0.05);
    g.beginPath();
    for (let x = 0; x <= w; x += 4) g.lineTo(x, y + Math.sin(x * 0.09 + i * 2) * (1 + i * 0.4));
    g.stroke();
  }
  g.fillStyle = night ? '#e8c15a' : '#f4f4fa'; // a little boat
  g.beginPath();
  g.moveTo(w * 0.27, h * 0.44); g.lineTo(w * 0.27, h * 0.7); g.lineTo(w * 0.4, h * 0.7);
  g.fill();
  g.fillStyle = night ? '#04101c' : '#2a1d3a';
  g.fillRect(w * 0.23, h * 0.71, w * 0.19, h * 0.05);
  cv.hasFrame = true;
  return cv;
}
let scenes = null;

// Draws an item's thumbnail; `t` moves it along (seconds since the mouse came over).
function drawThumb(cv, item, t) {
  scenes ||= [sampleScene(false), sampleScene(true)];
  const g = cv.getContext('2d');
  const { w, h } = THUMB;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  if (item.kind === 'audio') { drawSoundThumb(g, item); return; }
  if (item.kind === 'transition') {
    const p = t === null ? (/^(black|white)$/.test(item.type) ? 0.3 : 0.5) : Math.min(1, (t % 1.8) / 1.2);
    const tr = { type: item.type, dir: 'left', p, alone: false };
    stackLayers([false, true].map((arriving) => {
      const transitions = [{ ...tr, arriving }];
      return { canvas: scenes[+arriving], alpha: dissolveAlpha(transitions), t: 0, transitions };
    }), g, w, h);
    return;
  }
  const def = EFFECT_BY_TYPE.get(item.type);
  if (def.group === 'Frame') g.drawImage(scenes[1], 0, 0);
  const clip = { start: 0, in: 0, effects: [makeEffect(item.type, def.demo)] };
  stackLayers([{ canvas: scenes[0], alpha: 1, clip, t: 1.3 + (t || 0) }], g, w, h);
}

// Sound effects show what they do to a few drum-like hits.
function drawSoundThumb(g, item) {
  const { w, h } = THUMB;
  const frames = 28800;
  const s = new Float32Array(frames * 2);
  for (const [at, loud, hz] of [[0, 0.75, 90], [0.2, 0.35, 700], [0.32, 0.6, 180]]) {
    for (let i = Math.floor(at * FX_RATE); i < frames; i++) {
      const x = i / FX_RATE - at;
      const v = loud * Math.exp(-x * 16) * Math.sin(2 * Math.PI * hz * x);
      s[2 * i] += v;
      s[2 * i + 1] += v;
    }
  }
  const def = EFFECT_BY_TYPE.get(item.type);
  applySoundEffects([makeEffect(item.type, def.demo)], s, frames, 0, {});
  g.fillStyle = '#13131d';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#3ee6c8';
  const per = Math.floor(frames / (w / 4));
  for (let x = 0; x < w / 4; x++) {
    let l = 0;
    let r = 0;
    for (let i = x * per; i < (x + 1) * per; i++) { l = Math.max(l, Math.abs(s[2 * i])); r = Math.max(r, Math.abs(s[2 * i + 1])); }
    const up = Math.max(1, Math.min(1, l) * h * 0.46);
    const down = Math.max(1, Math.min(1, r) * h * 0.46);
    g.fillRect(x * 4, h / 2 - up, 2.5, up + down);
  }
}

// ---------- The panel ----------

const libraryItems = () => (library.tab === 'transition'
  ? TRANSITIONS.map((t) => ({ kind: 'transition', type: t.type, name: t.name, about: t.about, group: t.own ? 'Wave Cut Originals' : 'Between clips, or fades at the ends' }))
  : EFFECTS.filter((e) => e.kind === library.tab).map((e) => ({ kind: e.kind, type: e.type, name: e.name, about: e.about, group: e.group })));

const tiles = new Map(); // kind/type -> tile, kept so thumbnails are drawn once
let hovered = null;
function tileFor(item) {
  const key = `${item.kind}/${item.type}`;
  if (tiles.has(key)) return tiles.get(key);
  const el = make('div', 'lib-tile');
  el.title = item.about;
  el.draggable = true;
  const cv = sized(THUMB.w, THUMB.h);
  el.append(cv, make('span', '', item.name));
  drawThumb(cv, item, null);
  el.addEventListener('dragstart', (e) => {
    draggedFx = item;
    e.dataTransfer.setData(FX_DRAG, key);
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setDragImage(cv, 40, 24);
  });
  el.addEventListener('dragend', () => { draggedFx = null; markDrop(null); });
  el.addEventListener('dblclick', () => putOnClips(clipsForFx(item), item));
  if (item.kind !== 'audio') {
    // Moves while the mouse is over it.
    el.addEventListener('pointerenter', () => {
      const t0 = performance.now();
      const mine = (hovered = {});
      const tick = () => {
        if (hovered !== mine || !el.isConnected) { drawThumb(cv, item, null); return; }
        drawThumb(cv, item, (performance.now() - t0) / 1000);
        requestAnimationFrame(tick);
      };
      tick();
    });
    el.addEventListener('pointerleave', () => { hovered = null; });
  }
  tiles.set(key, el);
  return el;
}

function renderLibraryItems() {
  const list = $('fx-library').querySelector('.lib-list');
  const words = library.find.toLowerCase().split(/\s+/).filter(Boolean);
  const items = libraryItems().filter((it) => words.every((w) => `${it.name} ${it.about} ${it.group}`.toLowerCase().includes(w)));
  list.replaceChildren();
  let group = null;
  let grid = null;
  for (const it of items) {
    if (it.group !== group) {
      group = it.group;
      grid = make('div', 'lib-grid');
      list.append(make('div', 'fx-section', group), grid);
    }
    grid.append(tileFor(it));
  }
  if (!items.length) list.append(make('div', 'fx-empty', 'Nothing by that name here'));
}

function buildLibrary() {
  const box = $('fx-library');
  const find = make('input', 'lib-find');
  find.placeholder = 'Find an effect';
  find.addEventListener('input', () => { library.find = find.value; renderLibraryItems(); });
  find.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing here isn't a shortcut
    if (e.key === 'Escape') { find.value = library.find = ''; renderLibraryItems(); find.blur(); }
  });
  const tabs = make('div', 'lib-tabs');
  for (const [id, name] of LIBRARY_TABS) {
    const b = make('button', `tool${library.tab === id ? ' on' : ''}`, name);
    b.addEventListener('click', () => {
      library.tab = id;
      for (const x of tabs.children) x.classList.toggle('on', x === b);
      renderLibraryItems();
    });
    tabs.append(b);
  }
  const head = make('div', 'lib-head');
  head.append(tabs, find);
  box.replaceChildren(head, make('div', 'lib-list'));
  renderLibraryItems();
}

// ---------- Dropping onto a clip ----------

// Lights up the clip under the mouse, or just the end a transition would go on.
let marked = null;
function markDrop(el, end) {
  if (marked) marked.classList.remove('fx-drop', 'fx-drop-tin', 'fx-drop-tout');
  marked = el;
  if (el) el.classList.add(end ? `fx-drop-${end}` : 'fx-drop');
}
function dropEnd(el, e) {
  if (draggedFx.kind !== 'transition') return undefined;
  const r = el.getBoundingClientRect();
  return e.clientX < r.left + r.width / 2 ? 'tin' : 'tout';
}
lanesEl.addEventListener('dragover', (e) => {
  if (!draggedFx) return;
  const el = e.target.closest('.tl-clip');
  const no = el && fxRefusal(clipById(+el.dataset.id), draggedFx);
  if (no) setStatusHint(no);
  if (!el || no) { markDrop(null); return; }
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  markDrop(el, dropEnd(el, e));
});
lanesEl.addEventListener('dragleave', (e) => { if (draggedFx && !lanesEl.contains(e.relatedTarget)) markDrop(null); });
lanesEl.addEventListener('drop', (e) => {
  const el = draggedFx && e.target.closest('.tl-clip');
  if (!el) return;
  e.preventDefault();
  const c = clipById(+el.dataset.id);
  const end = dropEnd(el, e);
  markDrop(null);
  setMode('timeline');
  tl.selected = new Set([c.id]);
  putOnClips([c], draggedFx, end);
});
// The Adjust panel takes them too, for the clip it shows.
$('fx-body').addEventListener('dragover', (e) => { if (draggedFx && selectedClip()) e.preventDefault(); });
$('fx-body').addEventListener('drop', (e) => {
  if (!draggedFx || !selectedClip()) return;
  e.preventDefault();
  putOnClips([selectedClip()], draggedFx);
});

buildLibrary();
renderEffects();
