'use strict';
// The Adjust panel: the effects added to the selected clip, top to bottom in
// the order they run, and its transitions. A new clip has none; they come from
// the Effects panel (fx/library.js). Each change is one undo step, and changing
// a look never stops playback.

function selectedClip() {
  return tl.selected.size === 1 ? clipById([...tl.selected][0]) : null;
}

const make = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};

// After a change to how clips look or sound: redraw, but keep playing.
function lookChanged() {
  renderTimeline();
  renderEffects();
  redrawProgram();
}

function changeEffects(c, effects) {
  commit();
  c.effects = effects;
  lookChanged();
}

const closedCards = new Set(); // effect ids folded shut

function renderEffects() {
  const box = $('fx-body');
  const top = box.scrollTop;
  box.replaceChildren();
  const c = selectedClip();
  if (!c) {
    box.append(make('div', 'fx-empty', tl.selected.size > 1 ? 'Select one clip to adjust its effects' : 'Select a clip on the timeline'));
    return;
  }
  box.append(make('div', 'fx-title', c.m.name));
  const trans = transitionCards(c);
  for (const e of c.effects) box.append(effectCard(c, e));
  if (!c.effects.length) box.append(make('div', 'fx-empty', 'No effects yet. Drag one here from Effects, or double-click it.'));
  if (trans.length) box.append(make('div', 'fx-section', 'Transitions'), ...trans);
  box.scrollTop = top;
}

const iconButton = (text, title, action, cls = '') => {
  const b = make('button', `fx-icon ${cls}`, text);
  b.title = title;
  b.addEventListener('click', action);
  return b;
};

function effectCard(c, e) {
  const def = EFFECT_BY_TYPE.get(e.type);
  const card = make('div', `fx-card ${def.kind}${e.on ? '' : ' off'}`);
  const head = make('div', 'fx-head');
  const name = make('span', 'fx-name', def.name);
  name.title = `${def.about}\nClick to fold · drag to change the order`;
  name.addEventListener('click', () => {
    if (!closedCards.delete(e.id)) closedCards.add(e.id);
    card.classList.toggle('closed', closedCards.has(e.id));
  });
  head.append(
    iconButton('', e.on ? 'Turn off' : 'Turn on', () => changeEffects(c, c.effects.map((x) => (x.id === e.id ? { ...x, on: !x.on } : x))), 'fx-dot'),
    name,
    iconButton('↺', 'Back to its starting values', () => changeEffects(c, c.effects.map((x) => (x.id === e.id ? { ...x, params: makeEffect(e.type).params } : x)))),
    iconButton('✕', 'Remove', () => changeEffects(c, withoutEffect(c.effects, e.id))),
  );
  dragToReorder(card, head, c, e);
  card.classList.toggle('closed', closedCards.has(e.id));
  card.append(head);
  for (const p of def.params) {
    card.append(controlRow(p, () => c.effects.find((x) => x.id === e.id).params[p.key], (v) => {
      c.effects = withParam(c.effects, e.id, p.key, v);
      if (e.type === 'volume') renderClips();
      redrawProgram();
    }, lookChanged));
  }
  return card;
}

const CARD_DRAG = 'application/x-wavecut-card';
function dragToReorder(card, head, c, e) {
  head.draggable = true;
  head.addEventListener('dragstart', (ev) => { ev.dataTransfer.setData(CARD_DRAG, String(e.id)); ev.dataTransfer.effectAllowed = 'move'; });
  const below = (ev) => { const r = card.getBoundingClientRect(); return ev.clientY > r.top + r.height / 2; };
  const mark = (at) => { card.classList.toggle('drop-above', at === 'above'); card.classList.toggle('drop-below', at === 'below'); };
  card.addEventListener('dragover', (ev) => {
    if (!ev.dataTransfer.types.includes(CARD_DRAG)) return;
    ev.preventDefault();
    mark(below(ev) ? 'below' : 'above');
  });
  card.addEventListener('dragleave', () => mark(null));
  card.addEventListener('drop', (ev) => {
    const id = +ev.dataTransfer.getData(CARD_DRAG);
    if (!id) return;
    ev.preventDefault();
    mark(null);
    const i = c.effects.findIndex((x) => x.id === e.id) + (below(ev) ? 1 : 0);
    const before = c.effects[i];
    if (id !== e.id && !(before && before.id === id)) changeEffects(c, reordered(c.effects, id, before && before.id));
  });
}

// ---------- Transitions ----------

// The clip and side ('tin' or 'tout') that hold the transition at one end of c.
// Between two touching clips it belongs to the later one's start.
function transitionHolder(c, side) {
  const n = side === 'tout' && nextAdjacent(c);
  return n ? { clip: n, side: 'tin' } : { clip: c, side };
}

function transitionCards(c) {
  const cards = [];
  for (const end of ['tin', 'tout']) {
    const { clip, side } = transitionHolder(c, end);
    if (!(clip[side] > 0)) continue;
    const joined = side === 'tin' && prevAdjacent(clip);
    const card = make('div', 'fx-card trans');
    const head = make('div', 'fx-head');
    head.append(make('span', 'fx-name', end === 'tin' ? (joined ? 'From the clip before' : 'Start') : joined ? 'Into the next clip' : 'End'),
      iconButton('✕', 'Remove', () => { commit(); clip[side] = 0; timelineChanged(); }));
    card.append(head);
    const live = (k) => (v) => { clip[k] = v; redrawProgram(); };
    if (trackKind(clip.track) === 'video') {
      const kind = `${side}Kind`;
      const def = TRANSITION_BY_TYPE.get(clip[kind] || 'dissolve');
      card.append(controlRow(pick(kind, 'Style', 'dissolve', TRANSITIONS.map((t) => [t.type, t.name])), () => clip[kind] || 'dissolve', live(kind), timelineChanged));
      if (def.dirs) card.append(controlRow(pick(`${side}Dir`, 'Moves', 'left', DIRECTIONS), () => clip[`${side}Dir`] || 'left', live(`${side}Dir`), timelineChanged));
    }
    card.append(controlRow(num(side, 'Length', 1, frameDur(), 5, 's', { step: frameDur(), soft: true, floor: frameDur(), places: 2 }), () => clip[side], (v) => { clip[side] = v; renderClips(); redrawProgram(); }, timelineChanged));
    cards.push(card);
  }
  return cards;
}

// Puts a transition on one end of a clip.
function setTransition(c, end, type) {
  const { clip, side } = transitionHolder(c, end);
  if (!(clip[side] > 0)) clip[side] = DEFAULT_TRANSITION;
  clip[`${side}Kind`] = type;
}

// ---------- Controls ----------

// One control. get() reads the value, set(v) shows a change as it happens,
// done() finishes it. The undo step is taken before the first change.
function controlRow(p, get, set, done) {
  const row = make('div', `fx-row ${p.type}`);
  const label = make('span', 'fx-label', p.label);
  row.append(label);
  let changing = false;
  const change = (v) => {
    if (!changing) { commit(); changing = true; }
    set(clampParam(p, v));
  };
  const finish = () => { if (changing) { changing = false; done(); } };

  if (p.type === 'choice') {
    const s = make('select', 'fx-choice');
    for (const [v, text] of p.options) { const o = make('option', '', text); o.value = v; s.append(o); }
    s.value = get();
    s.addEventListener('change', () => { s.blur(); change(s.value); finish(); });
    row.append(s);
    return row;
  }
  if (p.type === 'color') {
    const i = make('input', 'fx-color');
    i.type = 'color';
    i.value = get();
    i.addEventListener('input', () => change(i.value));
    i.addEventListener('change', () => { i.blur(); finish(); });
    row.append(i);
    return row;
  }

  const slider = make('input', 'fx-slider');
  slider.type = 'range';
  slider.min = p.min;
  slider.max = p.max;
  slider.step = p.whole ? 1 : 'any';
  const field = make('input', 'fx-val');
  const show = () => {
    const v = get();
    slider.value = v;
    slider.style.setProperty('--at', `${Math.max(0, Math.min(1, (v - p.min) / (p.max - p.min))) * 100}%`);
    field.value = `${p.places ? v.toFixed(p.places) : +v.toFixed(Math.abs(v) < 10 ? 2 : 1)}`;
  };
  show();
  slider.addEventListener('input', () => { change(+slider.value); show(); });
  slider.addEventListener('change', finish);
  slider.addEventListener('pointerup', () => slider.blur()); // give the keyboard back to the shortcuts
  // Double-click the name to put one control back.
  label.title = 'Double-click to reset';
  label.addEventListener('dblclick', () => { change(p.v); show(); finish(); });

  // Drag the number sideways, or click it and type.
  let from = null;
  field.addEventListener('pointerdown', (e) => {
    if (document.activeElement === field) return;
    e.preventDefault();
    from = { x: e.clientX, v: get(), moved: false };
    field.setPointerCapture(e.pointerId);
  });
  field.addEventListener('pointermove', (e) => {
    if (!from) return;
    const dx = e.clientX - from.x;
    if (!from.moved && Math.abs(dx) < 2) return;
    from.moved = true;
    change(from.v + dx * p.step * (e.shiftKey ? 10 : 1));
    show();
  });
  field.addEventListener('pointerup', () => {
    if (!from) return;
    const { moved } = from;
    from = null;
    if (moved) finish(); else { field.focus(); field.select(); }
  });
  field.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing here isn't a shortcut
    if (e.key === 'Enter') field.blur();
    if (e.key === 'Escape') { show(); field.blur(); }
  });
  field.addEventListener('change', () => {
    const v = parseFloat(field.value);
    if (Number.isFinite(v)) { change(v); show(); finish(); } else show();
  });
  const value = make('span', 'fx-value');
  value.append(field, make('span', 'fx-unit', p.unit));
  row.append(slider, value);
  return row;
}

// Clicking a clip on the timeline brings its effects up.
lanesEl.addEventListener('pointerdown', (e) => {
  if (tl.tool === 'select' && e.target.closest('.tl-clip') && !e.shiftKey && !e.ctrlKey) revealPanel('fx');
});
