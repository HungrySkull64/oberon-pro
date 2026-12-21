'use strict';
// The controls in the Adjust panel: sliders with a number, colors and choices.
//
// controlRow(p, { get, set, done }) makes the row for control p (see params.js).
// get() reads the value, set(v) shows a change as it happens and done() finishes
// it. The undo step is taken before the first change. row.show() reads the value
// again, for when it changes by itself.

const make = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};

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

function controlRow(p, access) {
  const row = make('div', `fx-row ${p.type}`);
  const label = make('span', 'fx-label', p.label);
  const edit = oneChange(p, access);
  const build = { number: numberControl, color: colorControl, choice: choiceControl }[p.type];
  const { parts, show } = build(p, access.get, edit);
  label.title = 'Double-click to reset';
  label.addEventListener('dblclick', () => {
    edit.change(p.v);
    show();
    edit.finish();
  });
  row.append(label, ...parts);
  row.show = show;
  show();
  return row;
}

function choiceControl(p, get, edit) {
  const s = make('select', 'fx-choice');
  for (const [v, text] of p.options) {
    const o = make('option', '', text);
    o.value = v;
    s.append(o);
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
  const i = make('input', 'fx-color');
  i.type = 'color';
  i.addEventListener('input', () => edit.change(i.value));
  i.addEventListener('change', () => {
    i.blur();
    edit.finish();
  });
  return {
    parts: [i],
    show: () => {
      i.value = get();
    },
  };
}

const shortNumber = (p, v) => `${p.places ? v.toFixed(p.places) : +v.toFixed(Math.abs(v) < 10 ? 2 : 1)}`;

function numberControl(p, get, edit) {
  const slider = make('input', 'fx-slider');
  slider.type = 'range';
  slider.min = p.min;
  slider.max = p.max;
  slider.step = p.whole ? 1 : 'any';
  const field = make('input', 'fx-val');
  const show = () => {
    const v = get();
    const along = (v - p.min) / (p.max - p.min);
    slider.value = v;
    slider.style.setProperty('--at', `${Math.max(0, Math.min(1, along)) * 100}%`);
    if (document.activeElement !== field) field.value = shortNumber(p, v);
  };
  slider.addEventListener('input', () => {
    edit.change(+slider.value);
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

// Drag the number sideways to change it (Shift: ten times faster), or click to type.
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
    edit.change(from.v + dx * p.step * (e.shiftKey ? 10 : 1));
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
