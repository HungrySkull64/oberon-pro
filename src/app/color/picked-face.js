'use strict';
// The controls drawn for Picked Color: the button to point at a color, the three bars
// that show which hues, strengths and brightnesses are picked, and a wheel to tint them.
// Drag an end of a bar's window to widen it, or its middle to move it.

let shownPick = null; // id of the Picked Color that shows what it picks
const pickedShown = () => shownPick;

const BAR_W = 300;
const BAR_EDGE = 9; // screen pixels: this close to an end takes hold of it

// Each bar: its name, how its colors run, its window [from, to] out of the values, and
// the values for a window that was dragged.
const PICK_BARS = [
  {
    name: 'Hue',
    most: 360,
    paint: (x) => `hsl(${x * 360} 75% 55%)`,
    span: ({ hue, hueW }) => [hue - hueW / 2, hue + hueW / 2],
    set: ([a, b]) => ({
      hue: Math.round(((a + b) / 2 + 720) % 360),
      hueW: Math.round(Math.max(2, Math.min(360, b - a))),
    }),
  },
  {
    name: 'Strength',
    most: 100,
    paint: (x, p) => `hsl(${p.hue} ${x * 90}% 55%)`,
    span: (p) => [p.satLo, p.satHi],
    set: ([a, b]) => ({ satLo: a, satHi: b }),
  },
  {
    name: 'Light',
    most: 100,
    paint: (x) => `hsl(0 0% ${x * 100}%)`,
    span: (p) => [p.lightLo, p.lightHi],
    set: ([a, b]) => ({ lightLo: a, lightHi: b }),
  },
];

function pickedFace(c, e) {
  const face = make('div', 'pk-face');
  const tools = make('div', 'wh-match');
  const asking = sampler.now?.id === e.id;
  const point = make('button', `fx-tune pk-point${asking ? ' on' : ''}`, asking ? 'Done' : 'Pick from the picture');
  point.title = 'Click a color in the preview, or drag a box over all of it. Shift adds more';
  point.addEventListener('click', () => (asking ? sampler.close() : sampler.open(c, e.id)));
  const showing = shownPick === e.id;
  const shows = make('button', `fx-tune${showing ? ' on' : ''}`, 'Show what is picked');
  shows.title = 'Greys out the rest of the preview. Never in an export';
  shows.setAttribute('aria-pressed', showing);
  shows.addEventListener('click', () => {
    shownPick = showing ? null : e.id;
    lookChanged();
  });
  tools.append(point, shows);
  const bars = make('div', 'pk-bars');
  bars.append(tools, ...PICK_BARS.map((bar) => pickBar(c, e.id, bar)));
  const tint = make('div', 'wh-one');
  const params = ['X', 'Y'].map((end) => effectParam('picked', `tn${end}`));
  tint.append(wheelHead(c, e.id, 'Tint', params), wheel(c, e.id, 'tn', 'What is picked'));
  face.append(bars, tint);
  return [face];
}

function pickBar(c, id, bar) {
  const row = make('div', 'pk-row');
  const box = make('div', 'pk-bar');
  const cv = sized(BAR_W, 1);
  // Two windows, as one around the hues can go over the end and on at the start.
  const windows = [make('i'), make('i')];
  box.append(cv, ...windows);
  box.title = `${bar.name}: drag an end to pick more or less, or the middle to move it`;
  row.append(make('span', '', bar.name), box);
  const now = () => paramsAt(effectOf(c, id), adjustTime(c));
  box.show = () => {
    const p = now();
    const g = cv.getContext('2d');
    for (let x = 0; x < BAR_W; x++) {
      g.fillStyle = bar.paint(x / BAR_W, p);
      g.fillRect(x, 0, 1, 1);
    }
    const [a, b] = bar.span(p).map((v) => v / bar.most);
    const over = bar.name === 'Hue' && (a < 0 ? 1 : b > 1 ? -1 : 0);
    windows.forEach((w, i) => {
      w.hidden = i === 1 && !over;
      w.style.left = `${(a + i * over) * 100}%`;
      w.style.width = `${(b - a) * 100}%`;
    });
  };
  box.show();
  adjust.all.push(box);
  adjust.live.push(box);
  barMouse(box, bar, now, (values) => changeLive(c, id, values));
  return row;
}

// Where a dragged window goes. `part`: its lower end (0), upper end (1) or all of it (2).
function draggedSpan([a, b], part, by, { name, most }) {
  if (name === 'Hue') {
    if (part === 2) return [a + by, b + by];
    // Around the colors it grows from its middle, both ways.
    const wider = part ? by : -by;
    const half = Math.max(1, Math.min(180, (b - a) / 2 + wider));
    return [(a + b) / 2 - half, (a + b) / 2 + half];
  }
  const inside = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)));
  if (part === 0) return [inside(a + by, 0, b - 1), b];
  if (part === 1) return [a, inside(b + by, a + 1, most)];
  const shift = Math.max(-a, Math.min(most - b, by));
  return [Math.round(a + shift), Math.round(b + shift)];
}

function barMouse(box, bar, now, set) {
  let held = null;
  box.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    document.activeElement?.blur(); // the keys are for the edit again
    box.setPointerCapture(ev.pointerId);
    const r = box.getBoundingClientRect();
    const span = bar.span(now());
    const x = ev.clientX - r.left;
    const away = (v) => {
      const place = bar.name === 'Hue' ? (v + 360) % 360 : v;
      return Math.abs((place / bar.most) * r.width - x);
    };
    const near = [away(span[0]), away(span[1])];
    const part = Math.min(...near) > BAR_EDGE ? 2 : +(near[1] < near[0]);
    held = { x: ev.clientX, span, part, width: r.width, moved: false };
  });
  box.addEventListener('pointermove', (ev) => {
    if (!held || (!held.moved && ev.clientX === held.x)) return;
    if (!held.moved) commit();
    held.moved = true;
    const by = ((ev.clientX - held.x) / held.width) * bar.most;
    set(bar.set(draggedSpan(held.span, held.part, by, bar)));
  });
  const drop = () => {
    const { moved } = held || {};
    held = null;
    if (moved) lookChanged();
  };
  box.addEventListener('pointerup', drop);
  box.addEventListener('pointercancel', drop);
}
