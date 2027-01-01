'use strict';
// The controls in the Adjust panel: sliders with a number, colors and choices.
//
// controlRow(p, { get, set, done }) makes the row for control p (see params.js).
// get() reads the value, set(v) shows a change as it happens and done() finishes
// it. A number's row is one wide slider with its name and value written on it.
// The undo step is taken before the first change. row.show() reads the value
// again, for when it changes by itself. Some need to know whose control it is: `clip` and
// `effect`, its id.

// Turns a run of changes into one undo step.
function oneChange(p, { set, done }) {
  let changing = false;
  return {
    change(v) {
      if (!changing) commit();
      changing = true;
      set(clampParam(p, v));
    },
    finish() {
      if (!changing) return;
      changing = false;
      done();
    },
  };
}

// What builds each type of control (see params.js).
const CONTROLS = {
  number: numberControl,
  color: colorControl,
  choice: choiceControl,
  words: (...how) => wordsControl(...how), // shapes/controls.js, which loads later
  font: (...how) => fontControl(...how),
  lut: (...how) => lutControl(...how), // color/lut-shelf.js
  loops: (...how) => areaControl(...how), // areas/face.js
};

function controlRow(p, access) {
  const row = make('div', `fx-row ${p.type}`);
  const label = make('span', 'fx-label', p.label);
  const edit = oneChange(p, access);
  const build = CONTROLS[p.type];
  const { parts, show } = build(p, access.get, edit, access);
  const reset = make('button', 'fx-reset', '↺');
  reset.title = 'Back to its starting value';
  sayAs(reset, `Reset ${p.label}`);
  reset.addEventListener('click', () => {
    edit.change(p.v);
    edit.finish();
  });
  row.append(label, ...parts, reset);
  row.show = () => {
    show();
    row.classList.toggle('changed', access.get() !== p.v);
  };
  row.show();
  return row;
}

function choiceControl(p, get, edit) {
  const s = sayAs(make('select', 'fx-choice'), p.label);
  let box = s;
  for (const [v, text, group] of p.options) {
    const o = make('option', '', text);
    o.value = v;
    if (group && box.label !== group) {
      box = make('optgroup');
      box.label = group;
      s.append(box);
    }
    box.append(o);
  }
  s.addEventListener('change', () => {
    s.blur();
    edit.change(s.value);
    edit.finish();
  });
  return {
    parts: [s],
    show: () => {
      s.value = get();
    },
  };
}

function colorControl(p, get, edit) {
  const i = sayAs(make('input', 'fx-color'), p.label);
  i.type = 'color';
  i.addEventListener('input', () => edit.change(i.value));
  i.addEventListener('change', () => {
    i.blur();
    edit.finish();
  });
  const ofKit = kitColors(p, (color) => {
    edit.change(color);
    edit.finish();
  });
  const box = make('span', 'kit-pick');
  if (ofKit.length) box.append(i, ...ofKit);
  return {
    parts: [ofKit.length ? box : i],
    show: () => {
      i.value = get();
    },
  };
}

const shortNumber = (p, v) => `${p.places ? v.toFixed(p.places) : +v.toFixed(Math.abs(v) < 10 ? 2 : 1)}`;

// Drops digits nobody can see or hear, so a dragged value reads as what it is.
function tidyValue(p, v) {
  const places = Math.max(0, 3 - Math.ceil(Math.log10(Math.max(1e-3, p.log ? Math.abs(v) : p.max - p.min))));
  return +v.toFixed(places);
}

function numberControl(p, get, edit) {
  const slider = sayAs(make('input', 'fx-slider'), p.label);
  slider.type = 'range';
  // It runs from 0 to 1, as some values are not spread evenly along it (see params.js).
  slider.min = 0;
  slider.max = 1;
  slider.step = 'any';
  const field = sayAs(make('input', 'fx-val'), `${p.label} in numbers`);
  const show = () => {
    const v = get();
    const along = alongOf(p, v);
    slider.value = along;
    slider.setAttribute('aria-valuetext', `${shortNumber(p, v)} ${p.unit}`);
    slider.style.setProperty('--at', `${Math.max(0, Math.min(1, along)) * 100}%`);
    if (document.activeElement !== field) field.value = shortNumber(p, v);
  };
  slider.addEventListener('input', () => {
    edit.change(tidyValue(p, valueAlong(p, +slider.value)));
    show();
  });
  slider.addEventListener('change', edit.finish);
  slider.addEventListener('pointerup', () => slider.blur()); // give the keyboard back to the shortcuts
  scrubField(p, field, get, edit, show);
  typeInField(field, edit, show);
  const value = make('span', 'fx-value');
  value.append(field, make('span', 'fx-unit', p.unit));
  return { parts: [slider, value], show };
}

// Drag the number sideways to change it (Shift: ten times faster, Alt: ten times
// finer), or click to type.
function scrubField(p, field, get, edit, show) {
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
    const far = dx * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1);
    edit.change(tidyValue(p, p.log ? valueAlong(p, alongOf(p, from.v) + far / 200) : from.v + far * p.step));
    show();
  });
  field.addEventListener('pointerup', () => {
    if (!from) return;
    const { moved } = from;
    from = null;
    if (moved) {
      edit.finish();
      return;
    }
    field.focus();
    field.select();
  });
}

function typeInField(field, edit, show) {
  let left = false; // Escape: leave without changing anything
  field.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing here isn't a shortcut
    left = e.key === 'Escape';
    if (e.key === 'Enter' || left) field.blur();
  });
  field.addEventListener('blur', () => {
    const v = parseFloat(field.value);
    if (!left && Number.isFinite(v) && field.value !== field.dataset.before) edit.change(v);
    left = false;
    show();
    edit.finish();
  });
  field.addEventListener('focus', () => {
    field.dataset.before = field.value;
  });
}
