'use strict';
// The chosen step of a grade, laid out wide: what is drawn for it on the left, and its
// other controls on the right. They are the same controls as in Adjust (fx/adjust.js).

function stepView(c, e) {
  const def = EFFECT_BY_TYPE.get(e.type);
  const el = make('div', `gr-view fx-card video${e.on ? '' : ' off'}${def.face ? '' : ' plain'}`);
  el.dataset.type = e.type;
  const { face, looks, rows } = effectParts(c, e, def);
  const left = make('div', 'gr-face');
  const right = make('div', 'gr-controls');
  // Balance and Match go with the rows, which leaves the wheels more height.
  const buttons = face.filter((x) => x.classList.contains('wh-match'));
  left.append(...face.filter((x) => !buttons.includes(x)));
  right.append(...looks, ...buttons, ...rows);
  el.append(...(def.face ? [left] : []), right);
  el.addEventListener(
    'pointerdown',
    () => {
      adjust.focus = e.id;
      showOnPicture();
    },
    true,
  );
  return el;
}
