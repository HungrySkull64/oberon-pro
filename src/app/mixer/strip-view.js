'use strict';
// One strip of the Mixer panel: its effects, left or right, a fader beside its meter,
// the mute and solo switches, and what it makes way for.

// Offered on a strip's own button; the Effects panel has them all.
const STRIP_OFFERS = ['equalizer', 'leveler', 'deess', 'gate', 'room', 'width', 'limiter'];

function stripView(id) {
  const el = make('div', `mx-strip${id === MIX ? ' mix' : ''}${pickedStrip() === id ? ' picked' : ''}`);
  el.dataset.id = id;
  el.setAttribute('role', 'group');
  sayAs(el, stripName(id));
  const name = part(make('button', 'mx-name', stripName(id)), id, 'name');
  name.title = 'Show its effects in Adjust. What you add from Effects then goes on it';
  name.setAttribute('aria-pressed', pickedStrip() === id);
  name.addEventListener('click', () => pickStrip(id));
  el.append(name, stripEffectList(id), id === MIX ? make('div', 'mx-side') : panControl(id), faderParts(id));
  el.append(stripSwitches(id));
  el.classList.toggle('quiet', id !== MIX && !trackHeard(id));
  takeDrops(el, id);
  return el;
}

// Names a part, so the keyboard can stay on it when the strips are built again.
function part(el, id, name) {
  el.dataset.part = `${id} ${name}`;
  return el;
}

// Sound effects dragged from the Effects panel.
function takeDrops(el, id) {
  el.addEventListener('dragover', (e) => {
    if (draggedFx?.kind !== 'audio') return;
    e.preventDefault();
    el.classList.add('fx-drop');
  });
  el.addEventListener('dragleave', (e) => !el.contains(e.relatedTarget) && el.classList.remove('fx-drop'));
  el.addEventListener('drop', (e) => {
    if (draggedFx?.kind !== 'audio') return;
    e.preventDefault();
    putOnStrip(id, draggedFx);
  });
}

// ---------- Effects ----------

function stripEffectList(id) {
  const list = make('div', 'mx-effects');
  const c = stripClip(id);
  for (const e of c.effects) {
    const { name, about } = EFFECT_BY_TYPE.get(e.type);
    const row = make('div', `mx-effect${e.on ? '' : ' off'}`);
    const swap = () =>
      changeEffects(
        c,
        c.effects.map((x) => (x.id === e.id ? { ...x, on: !x.on } : x)),
      );
    const onOff = showPressed(iconButton('', e.on ? 'Turn off' : 'Turn on', swap, 'fx-dot'), e.on);
    sayAs(part(onOff, id, `on ${e.id}`), `${name} on ${stripName(id)}`);
    const open = part(make('button', 'mx-effect-name', name), id, `effect ${e.id}`);
    open.title = `${about}\nClick for its controls · right-click to remove it`;
    open.addEventListener('click', () => {
      adjust.focus = e.id;
      adjust.closed.delete(e.id);
      pickStrip(id);
      $('fx-body').querySelector(`[data-effect="${e.id}"]`)?.scrollIntoView({ block: 'nearest' });
    });
    row.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      const remove = () => changeEffects(c, withoutEffect(c.effects, e.id));
      openMenu(ev.clientX, ev.clientY, [{ heading: name }, { label: 'Remove', action: remove }]);
    });
    row.append(onOff, open);
    list.append(row);
  }
  const add = sayAs(part(make('button', 'mx-add', '+ Effect'), id, 'add'), `Add an effect to ${stripName(id)}`);
  add.title = 'Works on everything on this strip. You can also drag one here from Effects';
  add.addEventListener('click', () => offerEffects(id, add));
  list.append(add);
  return list;
}

function offerEffects(id, button) {
  const r = button.getBoundingClientRect();
  const offers = STRIP_OFFERS.map((type) => {
    const { name, about } = EFFECT_BY_TYPE.get(type);
    return { label: name, title: about, action: () => putOnStrip(id, { kind: 'audio', type }) };
  });
  const all = () => {
    pickStrip(id);
    showPanel('effects');
    showLibraryTab('audio');
    setStatusHint(`Double-click a sound effect to put it on ${stripName(id)}`);
  };
  openMenu(r.left, r.bottom + 2, [...offers, { line: true }, { label: 'All sound effects…', action: all }]);
}

// ---------- Level and side ----------

function panControl(id) {
  const p = num('pan', 'Side', 0, [-100, 100]);
  const row = controlRow(p, { get: () => trackById(id).pan || 0, set: (v) => setStripPan(id, v), done: lookChanged });
  row.classList.add('mx-side');
  const slider = part(sayAs(row.querySelector('.fx-slider'), `Side of ${stripName(id)}`), id, 'pan');
  slider.title = 'Left or right. Double-click for the middle';
  slider.addEventListener('dblclick', () => row.querySelector('.fx-reset').click());
  const field = row.querySelector('.fx-val');
  const show = row.show;
  row.show = () => {
    show();
    const v = Math.round(trackById(id).pan || 0);
    field.value = v ? `${v < 0 ? 'L' : 'R'} ${Math.abs(v)}` : 'Middle';
    row.classList.toggle('left', v < 0); // the number stays clear of the knob
  };
  for (const ev of ['input', 'blur', 'pointermove']) row.addEventListener(ev, () => row.show(), true);
  row.show();
  return row;
}

// The fader, on the same scale as the meter and its marks.
function faderParts(id) {
  const box = make('div', 'mx-level');
  const fader = part(make('input', 'mx-fader'), id, 'fader');
  Object.assign(fader, { type: 'range', min: 0, max: 1, step: 'any' });
  fader.title = 'How loud. Double-click for 0';
  const text = make('button', 'mx-db');
  text.title = 'Back to 0';
  const show = () => {
    const db = stripLevel(id);
    fader.value = faderPlace(db);
    text.textContent = levelText(db);
    sayAs(text, `${stripName(id)} is at ${levelText(db)} dB. Back to 0`);
    fader.setAttribute('aria-valuetext', `${levelText(db)} dB`);
  };
  sayAs(fader, `Level of ${stripName(id)}`);
  const p = num('level', 'Level', 0, levelRange(id), 'dB');
  const edit = oneChange(p, { set: (v) => setStripLevel(id, v), done: lookChanged });
  const put = (db) => {
    edit.change(db);
    show();
  };
  const reset = () => {
    put(0);
    edit.finish();
  };
  fader.addEventListener('input', () => {
    const db = faderLevel(+fader.value);
    put(Math.abs(db) < 0.4 ? 0 : db); // 0 is easy to find
  });
  fader.addEventListener('pointerup', () => fader.blur()); // give the keyboard back to the shortcuts
  fader.addEventListener('change', edit.finish);
  fader.addEventListener('keydown', (e) => {
    const by = { ArrowUp: 0.5, ArrowDown: -0.5, PageUp: 3, PageDown: -3 }[e.key];
    if (!by) return;
    e.preventDefault();
    put(stripLevel(id) + by);
    edit.finish();
  });
  for (const el of [fader, text]) el.addEventListener(el === text ? 'click' : 'dblclick', reset);
  const peak = make('button', 'mx-peak', '–');
  peak.title = 'The highest peak so far, in dB. Above 0 it crackles. Click to start over';
  sayAs(peak, `Highest peak of ${stripName(id)}: start over`);
  peak.addEventListener('click', forgetPeaks);
  const meter = make('div', 'mx-meter');
  meter.append(make('i'), make('i'));
  box.append(peak, fader, meter, levelScale(), text);
  show();
  return box;
}

function levelScale() {
  const scale = make('div', 'mx-scale');
  scale.setAttribute('aria-hidden', true);
  for (const db of [12, 6, 0, -6, -12, -24, -40]) {
    const mark = make('span', db ? '' : 'zero', String(Math.abs(db)));
    mark.style.bottom = `${100 * faderPlace(db)}%`;
    scale.append(mark);
  }
  return scale;
}

// ---------- Mute, solo and making way ----------

function stripSwitches(id) {
  const box = make('div', 'mx-switches');
  if (id === MIX) return box;
  const t = trackById(id);
  for (const [field, letter, title] of TRACK_SWITCHES[t.kind].filter(([f]) => ['mute', 'solo'].includes(f))) {
    const b = part(showPressed(make('button', 'tl-switch', letter), t[field]), id, field);
    b.title = title;
    sayAs(b, `${field === 'mute' ? 'Mute' : 'Solo'} ${stripName(id)} in the mixer`);
    b.addEventListener('click', () => flipSwitch(t, field));
    box.append(b);
  }
  const duck = duckOf(t);
  const b = part(make('button', `mx-duck${duck ? ' on' : ''}`), id, 'duck');
  b.textContent = duck ? `↓ ${trackLabel(trackById(duck.under))}` : 'Make way';
  sayAs(b, duck ? `${stripName(id)} makes way for ${stripName(duck.under)}` : `Make ${stripName(id)} make way`);
  b.title = 'Goes down by itself while another track has something to say: music under a voice';
  b.addEventListener('click', () => duckMenu(id, b));
  box.append(b);
  return box;
}

const DUCK_AMOUNTS = [
  [6, 'A little (6 dB)'],
  [12, 'Clearly (12 dB)'],
  [18, 'A lot (18 dB)'],
  [30, 'Almost away (30 dB)'],
];
const DUCK_SPEEDS = [
  [250, 'Quickly'],
  [600, 'Gently'],
  [1500, 'Slowly'],
];

function duckMenu(id, button) {
  const t = trackById(id);
  const now = duckOf(t);
  const put = (duck) => {
    commit();
    if (duck) trackById(id).duck = duck;
    else delete trackById(id).duck;
    lookChanged();
  };
  const choices = (field, list) =>
    list.map(([v, label]) => ({ label, checked: now[field] === v, action: () => put({ ...now, [field]: v }) }));
  const others = mixerTracks().filter((x) => x.id !== id);
  const items = [
    { heading: `${stripName(id)} goes down while there is sound on` },
    { label: 'Nothing: it stays as it is', checked: !now, action: () => put(null) },
    ...others.map((x) => ({
      label: trackLabel(x),
      checked: now?.under === x.id,
      action: () => put({ ...DUCK_START, ...now, under: x.id }),
    })),
  ];
  if (now) items.push({ line: true }, { heading: 'By how much' }, ...choices('by', DUCK_AMOUNTS));
  if (now) items.push({ line: true }, { heading: 'And comes back' }, ...choices('back', DUCK_SPEEDS));
  const r = button.getBoundingClientRect();
  openMenu(r.left, r.top, items);
}
