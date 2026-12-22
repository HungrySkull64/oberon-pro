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

// ---------- Putting effects on clips ----------

function fxDef({ kind, type, sound }) {
  if (kind !== 'transition') return EFFECT_BY_TYPE.get(type);
  return (sound ? SOUND_TRANSITION_BY_TYPE : TRANSITION_BY_TYPE).get(type);
}
// Where something dropped on c goes: the half of a linked pair that can take it.
const fxTarget = (c, item) => clipForEffect(c, item.sound ? 'audio' : item.kind);

// Why this can't go on that clip, or null if it can.
function fxRefusal(c, item) {
  if (trackLocked(c.track)) return `${trackLabel(trackById(c.track))} is locked`;
  const name = fxDef(item).name;
  if (item.sound) return takesEffects(c, 'audio') ? null : `${name} goes between two sounds`;
  if (item.kind === 'transition' || takesEffects(c, item.kind)) return null;
  if (item.kind === 'video') return `${name} works on pictures, not sound`;
  return c.use === 'video'
    ? `${name} goes on the sound, and this clip is only the picture`
    : `${c.m.name} has no sound`;
}

// Puts something on the clips given, or on those selected. A transition restyles
// the one picked on the timeline, if there is one.
function addFx(item, clips) {
  const picked = item.kind === 'transition' ? pickedTransitions() : [];
  if (item.sound) addSoundTransition(item, picked, clips || clipsForFx(item));
  else if (picked.length) restyleTransitions(picked, item);
  else putOnClips(clips || clipsForFx(item), item);
}

// Between two sounds: restyles the one picked, or mixes a clip with the next one
// (end 'tin': with the one before).
function addSoundTransition(item, picked, clips, end) {
  const own = picked.find((h) => trackKind(h.clip.track) === 'audio' && joinsClips(h));
  const c = own ? own.clip : clips.map((x) => fxTarget(x, item)).find((x) => !fxRefusal(x, item));
  if (!c) {
    setStatusHint('Select a sound on the timeline first');
    return;
  }
  const before = tl.clips.filter((x) => nextOnTrack(x) === c).sort((a, b) => b.start - a.start)[0];
  const first = own || end === 'tin' || (!end && !nextOnTrack(c)) ? before : c;
  revealPanel('fx');
  if (item.type !== 'dissolve') blendWithNext(first || c, item.type);
  else if (own) restyleSound(c, item);
  else {
    commit();
    putTransitions([c], 'dissolve', end || 'tout');
    setStatusHint('Crossfade added. Drag its edges on the timeline to make it longer or shorter');
  }
}

function restyleSound(c, item) {
  commit();
  setSoundStyle(c, item.type);
  timelineChanged();
  setStatusHint(`Changed to ${item.name}`);
}

// Gives the transition picked on the timeline another style.
function restyleTransitions(holders, item) {
  commit();
  for (const { clip, side } of holders) if (trackKind(clip.track) === 'video') clip[`${side}Kind`] = item.type;
  timelineChanged();
  setStatusHint(`Changed to ${fxDef(item).name}`);
}

// On one end of the clips, which then is the transition picked, or on both ends.
function putTransitions(clips, style, end) {
  for (const c of clips) {
    const type = trackKind(c.track) === 'audio' ? 'dissolve' : style;
    for (const side of end ? [end] : ['tin', 'tout']) setTransition(c, side, type);
  }
  if (end) pickTransition(transitionHolder(clips[0], end));
  timelineChanged();
}

// end: which end of the clip a transition goes on ('tin' or 'tout'); both if not given.
function putOnClips(clips, item, end) {
  const targets = [...new Set(clips.map((c) => fxTarget(c, item)))];
  const ok = targets.filter((c) => !fxRefusal(c, item));
  if (!ok.length) {
    setStatusHint(targets.length ? fxRefusal(targets[0], item) : 'Select a clip on the timeline first');
    return;
  }
  commit();
  const name = fxDef(item).name;
  if (item.kind === 'transition') {
    putTransitions(ok, item.type, end);
  } else {
    for (const c of ok) {
      const e = newEffect(item.type, c, tl.playhead);
      c.effects = withEffect(c.effects, e);
      adjust.focus = e.id;
    }
    lookChanged();
  }
  revealPanel('fx');
  const count = countClips(ok);
  setStatusHint(`${name} added to ${count > 1 ? `${count} clips` : ok[0].m.name}`);
  if (item.kind === 'transition') return;
  const cards = $('fx-body').querySelectorAll(`.fx-card.${item.kind}`);
  cards[cards.length - 1]?.scrollIntoView({ block: 'nearest' });
}

// The selected clips, or the top one under the playhead that can take it.
function clipsForFx(item) {
  const sel = tl.clips.filter((c) => tl.selected.has(c.id));
  if (sel.length) return sel;
  const t = tl.playhead;
  const here = (c) => c.start <= t + 1e-9 && clipEnd(c) > t + 1e-9;
  const under = TRACKS.map((tr) => tl.clips.find((c) => c.track === tr.id && here(c))).filter(
    (c) => c && !fxRefusal(c, item),
  );
  if (under.length) {
    const found = withLinked([under[0]]);
    tl.selected = new Set(found.map((c) => c.id));
    return found;
  }
  return [];
}

// ---------- The panel ----------

const libraryItems = () =>
  library.tab === 'transition'
    ? [
        ...TRANSITIONS.map((t) => ({
          kind: 'transition',
          type: t.type,
          name: t.name,
          about: t.about,
          group: t.own ? 'Wave Cut Originals' : 'Between clips, or fades at the ends',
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
      }));

const tiles = new Map(); // kind/type -> tile, kept so thumbnails are drawn once
let hovered = null;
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
  if (item.kind !== 'audio') {
    // Moves while the mouse is over it.
    el.addEventListener('pointerenter', () => {
      const t0 = performance.now();
      const mine = (hovered = {});
      const tick = () => {
        if (hovered !== mine || !el.isConnected) {
          drawThumb(cv, item, null);
          return;
        }
        drawThumb(cv, item, (performance.now() - t0) / 1000);
        requestAnimationFrame(tick);
      };
      tick();
    });
    el.addEventListener('pointerleave', () => {
      hovered = null;
    });
  }
  tiles.set(key, el);
  return el;
}

function renderLibraryItems() {
  const list = $('fx-library').querySelector('.lib-list');
  const words = library.find.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (it) => {
    const text = `${it.name} ${it.about} ${it.group}`.toLowerCase();
    return words.every((w) => text.includes(w));
  };
  const items = libraryItems().filter(matches);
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
  const c = el && fxTarget(clipById(+el.dataset.id), draggedFx);
  const no = c && fxRefusal(c, draggedFx);
  if (no) setStatusHint(no);
  if (!el || no) {
    markDrop(null);
    return;
  }
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  markDrop(lanesEl.querySelector(`.tl-clip[data-id="${c.id}"]`), dropEnd(el, e));
});
lanesEl.addEventListener('dragleave', (e) => {
  if (draggedFx && !lanesEl.contains(e.relatedTarget)) markDrop(null);
});
lanesEl.addEventListener('drop', (e) => {
  const el = draggedFx && e.target.closest('.tl-clip');
  if (!el) return;
  e.preventDefault();
  const c = clipById(+el.dataset.id);
  const end = dropEnd(el, e);
  markDrop(null);
  setMode('timeline');
  const clips = withLinked([fxTarget(c, draggedFx)]);
  tl.selected = new Set(clips.map((x) => x.id));
  if (draggedFx.sound) addSoundTransition(draggedFx, [], clips, end);
  else putOnClips(clips, draggedFx, end);
});
// The Adjust panel takes them too, for the clip it shows.
$('fx-body').addEventListener('dragover', (e) => {
  if (draggedFx && (adjustedClips().length || pickedTransitions().length)) e.preventDefault();
});
$('fx-body').addEventListener('drop', (e) => {
  if (!draggedFx || !(adjustedClips().length || pickedTransitions().length)) return;
  e.preventDefault();
  addFx(draggedFx, adjustedClips());
});

buildLibrary();
renderEffects();
