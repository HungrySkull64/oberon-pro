'use strict';
// The controls only text has: a box to type in, and the fonts on this computer.
// How a control works: fx/controls.js.

function wordsControl(p, get, edit) {
  const box = sayAs(make('textarea', 'fx-words'), p.label);
  box.rows = 2;
  box.spellcheck = false;
  box.addEventListener('input', () => edit.change(box.value));
  box.addEventListener('blur', () => edit.finish());
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    box.blur();
  });
  return {
    parts: [box],
    show: () => {
      if (document.activeElement !== box) box.value = get();
    },
  };
}

// Puts the cursor in the words of the text being adjusted, with all of them picked.
function editWords() {
  const box = $('fx-body').querySelector('.fx-words');
  if (!box) return;
  box.focus();
  box.select();
}

// Fonts nearly every computer has, until its own list has been asked for. That can
// only be done after a click, so it happens when a font menu is first opened.
let fontNames = ['Arial', 'Courier New', 'Georgia', 'Impact', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
let askedFonts = false;

async function readFonts() {
  if (askedFonts || !window.queryLocalFonts) return;
  askedFonts = true;
  try {
    const found = await window.queryLocalFonts();
    if (found.length) fontNames = [...new Set(found.map((f) => f.family))].sort((a, b) => a.localeCompare(b));
  } catch {
    // The short list stays.
  }
}

function fontControl(p, get, edit) {
  const list = sayAs(make('select', 'fx-choice'), p.label);
  const fill = () => {
    const now = get();
    const names = fontNames.includes(now) ? fontNames : [now, ...fontNames];
    list.replaceChildren(
      ...names.map((name) => {
        const o = make('option', '', name);
        o.value = name;
        o.style.fontFamily = `"${name}"`;
        return o;
      }),
    );
    list.value = now;
    if (list.matches(':open')) list.selectedOptions[0].focus(); // the arrow keys go on from here
  };
  // Not while it is open: the font being clicked would be swapped for a new one.
  const show = () => {
    if (!list.matches(':open')) fill();
  };
  list.addEventListener('pointerenter', show);
  list.addEventListener('pointerdown', () => {
    if (!list.matches(':open') && !askedFonts) readFonts().then(fill);
  });
  list.addEventListener('change', () => {
    list.blur();
    edit.change(list.value);
    edit.finish();
  });
  return { parts: [list], show };
}
