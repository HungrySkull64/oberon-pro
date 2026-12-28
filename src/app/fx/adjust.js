'use strict';
// The Adjust panel: the effects added to the selected clip, top to bottom in
// the order they run, and its transitions; or the transition picked. A new clip
// has none; they come from the Effects panel (library.js). Each change is one
// undo step, and changing a look never stops playback.

// After a change to how clips look or sound: redraw, but keep playing.
function lookChanged() {
  shareCaptionStyle(adjustedClips()[0]);
  renderTimeline();
  renderEffects();
  redrawProgram();
  lookForShake();
}

function changeEffects(c, effects) {
  commit();
  c.effects = effects;
  lookChanged();
}

// What can be dragged on the picture for the effect last touched.
function showOnPicture() {
  spots.show();
  areaDraw.show();
  areaEdit.show();
  shapeFrame.show();
  picking.show();
  sampler.show();
  compare.place();
}

const adjust = {
  closed: new Set(), // ids of effects folded shut
  areaOpen: new Set(), // folded parts that are open: effect id and name
  live: [], // things in the panel that follow the playhead; each has show()
  all: [], // everything in the panel that shows a value
  clips: [], // the clips whose effects are in the panels, and
  shown: '', // the ids of those effects
  focus: null, // id of the effect last touched, whose spot shows on the picture
};

// Both panels that show a clip's effects: this one and Color (color/panel.js).
function renderEffects() {
  adjust.live = [{ show: showOnPicture }];
  adjust.all = [];
  adjust.clips = [...adjusting(), gradedClip()].filter(Boolean);
  adjust.shown = effectIds();
  renderAdjust();
  renderGrade();
}
const effectIds = () => adjust.clips.flatMap((c) => c.effects.map((e) => e.id)).join();

function renderAdjust() {
  const box = $('fx-body');
  const top = box.scrollTop;
  box.replaceChildren();
  const picked = pickedTransitions();
  if (picked.length) {
    box.append(...transitionPanel(picked));
    showOnPicture();
    return;
  }
  const clips = adjusting();
  if (!clips.length) {
    const many = tl.selected.size > 1;
    box.append(
      make(
        'div',
        'fx-empty',
        many ? 'Select one clip to adjust its effects' : 'Select a clip or a transition on the timeline',
      ),
    );
    showOnPicture();
    return;
  }
  box.append(clipTitle(clips[0]));
  if (isCaption(clips[0])) box.append(captionStyleRow(clips[0]));
  if (!clips.some((c) => c.effects.length))
    box.append(make('div', 'fx-empty', 'No effects yet. Drag one here from Effects, or double-click it.'));
  for (const c of clips) box.append(...clipCards(c, clips.length > 1));
  box.scrollTop = top;
  showOnPicture();
}

// The clip's name, with its speed beside it.
function clipTitle(c) {
  const title = make('div', 'fx-title', c.strip ? `${stripName(c.strip)} · all of it` : clipName(c));
  if (c.strip || isStill(c.m)) return title;
  const b = make('button', 'tool speed-button', `Speed ${speedLabel(c)}`);
  b.title = 'Play it faster, slower or backwards (Ctrl+R)';
  b.addEventListener('click', openSpeed);
  title.append(b);
  return title;
}

// One clip's effects and transitions. In a linked pair each half has its own heading.
function clipCards(c, inPair) {
  const half = inPair && trackKind(c.track) === 'video' ? 'Picture' : 'Sound';
  const cards = c.effects.map((e) => effectCard(c, e));
  const trans = c.strip ? [] : transitionCards(c);
  if (inPair && cards.length) cards.unshift(make('div', 'fx-section', half));
  if (trans.length) cards.push(make('div', 'fx-section', inPair ? `${half} transitions` : 'Transitions'), ...trans);
  return cards;
}

// Called whenever the playhead moves: keyframed controls show their value there.
function refreshAdjust() {
  // Effects were added or taken away, and the controls are about to be built again.
  if (effectIds() !== adjust.shown) return;
  for (const x of adjust.live) x.show();
}

// ---------- One effect ----------

const iconButton = (text, title, action, cls = '') => {
  const b = sayAs(make('button', `fx-icon ${cls}`, text), title);
  b.title = title;
  b.addEventListener('click', action);
  return b;
};

function effectCard(c, e) {
  const def = EFFECT_BY_TYPE.get(e.type);
  const card = make('div', `fx-card ${def.kind}${e.on ? '' : ' off'}`);
  const head = effectHeader(c, e, def, card);
  if (def.kind !== 'layer') dragToReorder(card, head, c, e);
  card.dataset.effect = e.id;
  card.classList.toggle('closed', adjust.closed.has(e.id));
  card.append(head);
  card.addEventListener(
    'pointerdown',
    () => {
      adjust.focus = e.id;
      showOnPicture();
    },
    true,
  );
  const { looks, face, rows } = effectParts(c, e, def);
  card.append(...looks, ...face, ...rows);
  return card;
}

const FACES = {
  wheels: wheelsFace,
  curves: curveFace,
  picked: pickedFace,
  spots: (...e) => spotsFace(...e),
  subject: (...e) => subjectFace(...e),
  reframe: (...e) => reframeFace(...e),
  steady: (...e) => steadyFace(...e),
  stick: (...e) => stickFace(...e),
};

// What an effect is set with, in three lists: `looks`, its ready-made settings; `face`,
// what is drawn for it; and `rows`, its other controls.
function effectParts(c, e, def) {
  const looks = [];
  if (looksOf(e.type).length > 1 || def.params.length > 1) looks.push(lookRow(c, e));
  if (def.tune && !c.strip) looks.push(tuneButton(c, e));
  const face = def.filters ? [soundGraph(c, e, def)] : [];
  if (def.face) face.push(...FACES[def.face](c, e, def));
  const shown = def.params.filter((p) => !p.onFace && (!p.shown || p.shown(e.params)));
  const rows = shown.filter((x) => !x.extra && !x.fold).flatMap((p) => effectControl(c, e, p));
  for (const name of new Set(shown.flatMap((x) => x.fold || []))) {
    const folded = shown.filter((x) => x.fold === name);
    rows.push(foldedPart(c, e, name, folded));
  }
  const extra = shown.filter((x) => x.extra);
  if (extra.length) rows.push(foldedPart(c, e, 'Blend & area', extra));
  return { looks, face, rows };
}

const swapEffect = (c, id, change) =>
  changeEffects(
    c,
    c.effects.map((e) => (e.id === id ? { ...e, ...change } : e)),
  );

// What to change to put an effect back as it is when added. Typed words stay, and how the
// camera moved.
function startingValues(e) {
  const kept = EFFECT_BY_TYPE.get(e.type).params.filter((p) => ['words', 'list', 'motion'].includes(p.type));
  const { params } = makeEffect(e.type, Object.fromEntries(kept.map((p) => [p.key, e.params[p.key]])));
  return { params, keys: undefined };
}

function effectHeader(c, e, def, card) {
  const head = make('div', 'fx-head');
  const name = make('span', 'fx-name', isGradeStep(e) ? stepName(e) : def.name);
  const own = def.kind === 'layer'; // what the clip is: always on, and always first
  name.title = `${def.about}\nClick to fold${own ? '' : ' · drag to change the order'}`;
  name.setAttribute('role', 'button');
  name.setAttribute('aria-expanded', !adjust.closed.has(e.id));
  name.addEventListener('click', () => {
    if (!adjust.closed.delete(e.id)) adjust.closed.add(e.id);
    card.classList.toggle('closed', adjust.closed.has(e.id));
    name.setAttribute('aria-expanded', !adjust.closed.has(e.id));
  });
  const onOff = iconButton('', e.on ? 'Turn off' : 'Turn on', () => swapEffect(c, e.id, { on: !e.on }), 'fx-dot');
  const reset = iconButton('↺', 'Back to its starting values', () => swapEffect(c, e.id, startingValues(e)));
  const remove = iconButton('✕', 'Remove', () => changeEffects(c, withoutEffect(c.effects, e.id)));
  sayAs(onOff, `${onOff.title} ${def.name}`);
  sayAs(reset, `Reset ${def.name}`);
  sayAs(remove, `Remove ${def.name}`);
  head.append(...(own ? [name, reset] : [onOff, name, reset, remove]));
  return head;
}

// Sets controls of effect `id` to `values` as they are being dragged: everything
// that shows them follows, but the panel is not built again.
function changeLive(c, id, values) {
  if (Object.keys(values).some((key) => isKeyed(effectOf(c, id), key))) comeToClip(c);
  for (const [key, v] of Object.entries(values)) c.effects = withValue(c.effects, id, key, v, adjustTime(c));
  for (const x of adjust.all) x.show();
  showOnPicture();
  if (effectOf(c, id).type === 'volume') renderClips();
  redrawProgram();
}

// A control with its keyframe button and, once it has keyframes, its lane.
function effectControl(c, e, p) {
  const key = keyButton(c, e.id, p);
  const row = controlRow(p, {
    get: () => valueAt(effectOf(c, e.id), p, adjustTime(c)),
    set: (v) => changeLive(c, e.id, { [p.key]: v }),
    done: () => {
      lookChanged();
      if (p.key === 'area') areaChosen(c, e.id);
    },
    clip: c,
    effect: e.id,
  });
  row.prepend(key);
  row.addEventListener('contextmenu', (ev) => keyMenu(ev, c, e.id, p));
  adjust.all.push(row, key);
  if (!isKeyed(e, p.key)) return [row];
  adjust.live.push(row, key);
  return [row, keyLane(c, e.id, [p])];
}

// Controls that are folded away until wanted.
function foldedPart(c, e, name, params) {
  const used = params.some((p) => isKeyed(e, p.key) || (p.extra && (e.params[p.key] ?? p.v) !== p.v));
  const rows = params.flatMap((p) => effectControl(c, e, p));
  return foldBox(`${e.id} ${name}`, name, used, rows);
}

// Rows under a heading that opens them. `id`: by what to remember that it is open.
function foldBox(id, name, used, rows) {
  const part = make('div', `fx-area${used || adjust.areaOpen.has(id) ? ' open' : ''}`);
  const title = make('button', 'fx-area-title', name);
  title.setAttribute('aria-expanded', part.classList.contains('open'));
  title.addEventListener('click', () => {
    const open = part.classList.toggle('open');
    title.setAttribute('aria-expanded', open);
    if (open) adjust.areaOpen.add(id);
    else adjust.areaOpen.delete(id);
  });
  part.append(title, ...rows);
  return part;
}

// ---------- Changing the order ----------

const CARD_DRAG = 'application/x-oberon-card';

function dragToReorder(card, head, c, e) {
  head.draggable = true;
  head.addEventListener('dragstart', (ev) => {
    ev.dataTransfer.setData(CARD_DRAG, String(e.id));
    ev.dataTransfer.effectAllowed = 'move';
  });
  const below = (ev) => {
    const r = card.getBoundingClientRect();
    return ev.clientY > r.top + r.height / 2;
  };
  const mark = (at) => {
    card.classList.toggle('drop-above', at === 'above');
    card.classList.toggle('drop-below', at === 'below');
  };
  card.addEventListener('dragover', (ev) => {
    if (!ev.dataTransfer.types.includes(CARD_DRAG)) return;
    ev.preventDefault();
    mark(below(ev) ? 'below' : 'above');
  });
  card.addEventListener('dragleave', () => mark(null));
  card.addEventListener('drop', (ev) => {
    const id = +ev.dataTransfer.getData(CARD_DRAG);
    if (!c.effects.some((x) => x.id === id)) return; // from the pair's other half
    ev.preventDefault();
    mark(null);
    const i = c.effects.findIndex((x) => x.id === e.id) + (below(ev) ? 1 : 0);
    const before = c.effects[i];
    if (id === e.id || (before && before.id === id)) return;
    changeEffects(c, reordered(c.effects, id, before && before.id));
  });
}

// Clicking a clip on the timeline brings its effects up.
lanesEl.addEventListener('pointerdown', (e) => {
  const alone = tl.tool === 'select' && e.target.closest('.tl-clip') && !e.shiftKey && !e.ctrlKey;
  if (alone && !gradeShowing()) revealPanel('fx');
});
