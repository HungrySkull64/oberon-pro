'use strict';
// The row of a drawn area in the Adjust panel: drawing it, and the magic wand. How a
// control works: fx/controls.js.

function areaControl(p, get, edit, { clip: c, effect: id }) {
  const draw = make('button', 'btn');
  const wand = make('button', 'btn', 'Magic wand…');
  draw.addEventListener('click', () => areaDraw.open(c, id));
  wand.addEventListener('click', () => openWand(c, id));
  const byWand = canIsolate(c);
  wand.disabled = !byWand;
  wand.title = byWand
    ? 'Click something in the picture, and the shape wraps itself around it'
    : 'Only for clips from a video or a picture';
  const parts = make('div', 'area-buttons');
  parts.append(draw, wand);
  return {
    parts: [parts],
    show: () => {
      const some = !!get();
      draw.textContent = some ? 'Draw more…' : 'Draw…';
      draw.classList.toggle('primary', !some);
      draw.title = some ? 'The effect works inside all of them' : 'Click around an area, or draw it freely';
    },
  };
}

// After choosing where an effect works: a drawn shape that isn't there yet is drawn now.
function areaChosen(c, id) {
  const { area, areaPath } = effectOf(c, id).params;
  if (area === 'drawn' && !areaPath) areaDraw.open(c, id);
  else areaDraw.close();
}
