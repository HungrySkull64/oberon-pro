'use strict';
// The Color panel: the grade of the clip under the playhead as a row of steps, each one
// effect, and the controls of the step that is chosen. The grade itself: grade.js.

// What can be added as a step, in the order offered.
const STEP_TYPES = [
  ['wheels', 'curves', 'picked', 'huecurves'],
  ['cameralog', 'lut'],
  ['light', 'color', 'levels', 'threetone', 'mono'],
];

const gradePanel = {
  clip: null, // id of the clip shown
  step: null, // id of the step chosen
  place: 0, // its place in the row, so the next clip opens on the same one
};

const canGrade = (c) => !!c && takesEffects(c, 'video') && !trackLocked(c.track);

// The clip being graded: the selected one if it is on screen, or the top one under the
// playhead. Text and shapes only if selected. Null when the panel isn't in the layout.
function gradedClip() {
  if (!dockFind(layout.tree, 'grade')) return null;
  const picked = adjustedClips().find(canGrade);
  if (picked && isAt(picked, tl.playhead)) return picked;
  const tracks = TRACKS.filter((tr) => tr.kind === 'video');
  const under = tracks.map((tr) => tl.clips.find((c) => c.track === tr.id && isAt(c, tl.playhead)));
  return under.find((c) => canGrade(c) && !isMade(c)) || picked || null;
}

function chosenStep(steps) {
  const e = steps.find((x) => x.id === gradePanel.step) || steps[Math.min(gradePanel.place, steps.length - 1)];
  if (e) Object.assign(gradePanel, { step: e.id, place: steps.indexOf(e) });
  return e;
}

function renderGrade() {
  const c = gradedClip();
  gradePanel.clip = c ? c.id : null;
  // Another clip under the playhead: show that one's.
  adjust.live.push({ show: () => (gradedClip()?.id ?? null) !== gradePanel.clip && renderEffects() });
  const steps = c ? gradeOf(c.effects) : [];
  const now = chosenStep(steps);
  if (shownPick && shownPick !== now?.id) shownPick = null;
  $('gr-clip').textContent = c ? clipName(c) : '';
  $('gr-steps').replaceChildren(...steps.map((e, i) => stepChip(c, e, i, e === now)));
  for (const id of ['gr-add', 'gr-menu']) $(id).disabled = !c;
  for (const [id, on] of [
    ['gr-compare', compare.on],
    ['gr-hold', !!compare.held],
  ]) {
    $(id).classList.toggle('on', on);
    $(id).setAttribute('aria-pressed', on);
  }
  const body = $('gr-body');
  const top = body.querySelector('.gr-controls')?.scrollTop || 0;
  if (now) body.replaceChildren(stepView(c, now));
  else body.replaceChildren(c ? firstSteps(c) : make('div', 'fx-empty', 'Put the playhead on a clip to grade it'));
  const controls = body.querySelector('.gr-controls');
  if (controls) controls.scrollTop = top;
  looksPanel.due();
}

// Instead of an empty panel: the usual ways to begin.
function firstSteps(c) {
  const el = make('div', 'gr-first');
  el.append(make('p', '', 'No grade yet. Start with one of these, or pick a look on the left.'));
  const row = make('div');
  for (const type of ['wheels', 'curves', 'cameralog']) {
    const { name, about } = EFFECT_BY_TYPE.get(type);
    const b = make('button', 'btn', name);
    b.title = about;
    b.addEventListener('click', () => addStep(c, type));
    row.append(b);
  }
  el.append(row);
  return el;
}

// ---------- The row of steps ----------

function chooseStep(id) {
  gradePanel.step = id;
  sampler.close();
  renderEffects();
}

function addStep(c, type) {
  sampler.close();
  commit();
  const e = newEffect(type, c, tl.playhead);
  c.effects = withEffect(c.effects, e);
  gradePanel.step = adjust.focus = e.id;
  lookChanged();
  EFFECT_BY_TYPE.get(type).setUp?.(c, e.id);
}

function addStepMenu(c, button) {
  const item = (type) => {
    const { name, about } = EFFECT_BY_TYPE.get(type);
    return { label: name, title: about, action: () => addStep(c, type) };
  };
  const r = button.getBoundingClientRect();
  const items = STEP_TYPES.flatMap((group, i) => [...(i ? [{ line: true }] : []), ...group.map(item)]);
  openMenu(r.left, r.bottom + 2, items);
}

const swapStep = (c, id, change) =>
  changeEffects(
    c,
    c.effects.map((e) => (e.id === id ? { ...e, ...change } : e)),
  );

function stepChip(c, e, i, chosen) {
  const name = stepName(e);
  const chip = make('div', `gr-step${e.on ? '' : ' off'}${chosen ? ' chosen' : ''}`);
  chip.setAttribute('role', 'listitem');
  const onOff = make('button', 'gr-dot');
  onOff.title = e.on ? 'Turn this step off' : 'Turn this step on';
  onOff.setAttribute('aria-label', `Step ${i + 1}, ${name}`);
  onOff.setAttribute('aria-pressed', e.on);
  onOff.addEventListener('click', () => swapStep(c, e.id, { on: !e.on }));
  const open = make('button', 'gr-name', `${i + 1}  ${name}`);
  open.title = `${EFFECT_BY_TYPE.get(e.type).about}\nDrag to change the order · right-click for more`;
  if (chosen) open.setAttribute('aria-current', 'step');
  open.addEventListener('click', () => chooseStep(e.id));
  chip.append(onOff, open);
  chip.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    const r = chip.getBoundingClientRect();
    openMenu(r.left, r.bottom + 2, stepItems(c, e));
  });
  dragStep(chip, c, e);
  return chip;
}

function stepItems(c, e) {
  const steps = gradeOf(c.effects);
  const i = steps.indexOf(e);
  const move = (by) => changeEffects(c, movedStep(c.effects, e.id, by));
  return [
    { heading: stepName(e) },
    { input: 'Call it…', action: (title) => changeEffects(c, withTitle(c.effects, e.id, title)) },
    ...(e.title ? [{ label: 'Back to its own name', action: () => changeEffects(c, withTitle(c.effects, e.id)) }] : []),
    { line: true },
    { label: 'Move earlier', disabled: i <= 0, action: () => move(-1) },
    { label: 'Move later', disabled: i === steps.length - 1, action: () => move(1) },
    { label: 'Make a second one like it', action: () => doubleStep(c, e) },
    { label: 'Remove', action: () => changeEffects(c, withoutEffect(c.effects, e.id)) },
  ];
}

function doubleStep(c, e) {
  const copy = { ...e, id: nextEffectId++ };
  const at = c.effects.indexOf(e) + 1;
  gradePanel.step = copy.id;
  changeEffects(c, [...c.effects.slice(0, at), copy, ...c.effects.slice(at)]);
}

const STEP_DRAG = 'application/x-wavecut-step';

function dragStep(chip, c, e) {
  chip.draggable = true;
  chip.addEventListener('dragstart', (ev) => {
    ev.dataTransfer.setData(STEP_DRAG, String(e.id));
    ev.dataTransfer.effectAllowed = 'move';
  });
  const after = (ev) => {
    const r = chip.getBoundingClientRect();
    return ev.clientX > r.left + r.width / 2;
  };
  const mark = (side) => {
    chip.classList.toggle('drop-before', side === 'before');
    chip.classList.toggle('drop-after', side === 'after');
  };
  chip.addEventListener('dragover', (ev) => {
    if (!ev.dataTransfer.types.includes(STEP_DRAG)) return;
    ev.preventDefault();
    mark(after(ev) ? 'after' : 'before');
  });
  chip.addEventListener('dragleave', () => mark(null));
  chip.addEventListener('drop', (ev) => {
    mark(null);
    const id = +ev.dataTransfer.getData(STEP_DRAG);
    const steps = gradeOf(c.effects);
    if (id === e.id || !steps.some((x) => x.id === id)) return;
    ev.preventDefault();
    const rest = c.effects.filter((x) => x.id !== id);
    const before = rest[rest.findIndex((x) => x.id === e.id) + (after(ev) ? 1 : 0)];
    changeEffects(c, reordered(c.effects, id, before?.id));
  });
}
