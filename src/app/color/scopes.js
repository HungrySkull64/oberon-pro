'use strict';
// The Scopes panel: the preview's brightness and colors as graphs, to grade by more
// than the eye. The sums are in scope-sums.js.

const SCOPES = {
  wave: ['Light', 'How bright the picture is from left to right: black at the bottom, white at the top'],
  rgb: ['RGB', 'The same for red, green and blue. In a neutral picture the three are alike'],
  color: [
    'Color',
    'Which colors there are, stronger further out. Skin of any tone lies along the line, and pure colors in the boxes',
  ],
  spread: ['Spread', 'How much of the picture is dark, on the left, to bright, on the right'],
};
const SCOPE_GAP = 80; // ms between drawings while the picture changes
const SCOPE_PIXELS = 360; // the longer side of the copy they are worked out from
const SCOPE_HIGH = 256;
const COLOR_SIZE = 320;
const SCOPES_KEY = 'wavecut.scopes';
const CHANNEL_COLORS = [
  [255, 90, 90],
  [80, 220, 130],
  [90, 140, 255],
];

const scopes = { on: ['wave', 'color'], drawn: -1, at: 0, copy: null, zoom: COLOR_ZOOMS[0] };
scopes.picture = null; // the small copy they show
scopes.under = null; // the place in the picture under the mouse

function readScopes() {
  try {
    const on = JSON.parse(localStorage.getItem(SCOPES_KEY)).filter((s) => SCOPES[s]);
    if (on.length) scopes.on = on;
  } catch {
    /* nothing kept yet: start with the usual two */
  }
}

// The preview as it is now, small.
function smallPicture() {
  const k = SCOPE_PIXELS / Math.max(canvas.width, canvas.height);
  const [w, h] = [canvas.width, canvas.height].map((n) => Math.max(1, Math.round(n * k)));
  const cv = (scopes.copy ||= document.createElement('canvas'));
  if (cv.width !== w || cv.height !== h) [cv.width, cv.height] = [w, h];
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, 0, 0, w, h);
  return g.getImageData(0, 0, w, h);
}

// ---------- Drawing ----------

// Puts counts on a canvas in a color: a little is already visible, a lot is bright.
function glowCounts(g, counts, [w, h], color, left = 0) {
  const px = g.getImageData(left, 0, w, h);
  const most = counts.reduce((n, v) => Math.max(n, v), 1);
  for (let i = 0; i < counts.length; i++) {
    if (!counts[i]) continue;
    const bright = 0.25 + 0.75 * Math.pow(counts[i] / most, 0.35);
    const rgb = typeof color === 'function' ? color(i) : color;
    for (const ch of [0, 1, 2]) px.data[4 * i + ch] = Math.min(255, px.data[4 * i + ch] + rgb[ch] * bright);
  }
  g.putImageData(px, left, 0);
}

function blankScope(g, w, h, lines = [0, 0.25, 0.5, 0.75, 1]) {
  g.fillStyle = '#0b0b12';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#24243a';
  for (const y of lines) g.fillRect(0, Math.min(h - 1, Math.round(y * h)), w, 1);
}

// As wide as the picture's copy, so no column is left without pixels; the page
// stretches it.
function fitScope(g, w, h = SCOPE_HIGH) {
  if (g.canvas.width !== w || g.canvas.height !== h) Object.assign(g.canvas, { width: w, height: h });
  return [w, h];
}

const DRAW_SCOPE = {
  wave(g, { data, width }) {
    const [w, h] = fitScope(g, width);
    blankScope(g, w, h);
    glowCounts(g, waveCounts(data, width, w, h, brightness), [w, h], [200, 240, 230]);
  },
  rgb(g, { data, width }) {
    const w = Math.ceil(width / 2);
    const [all, h] = fitScope(g, w * 3);
    blankScope(g, all, h);
    CHANNEL_COLORS.forEach((color, ch) => {
      const counts = waveCounts(data, width, w - 2, h, (px, i) => px[i + ch]);
      glowCounts(g, counts, [w - 2, h], color, ch * w + 1);
    });
  },
  color(g, { data }) {
    const size = COLOR_SIZE;
    drawColorGrid(g, size);
    const at = (i) => [((i % size) / size) * 2 - 1, 1 - (Math.floor(i / size) / size) * 2];
    glowCounts(g, colorCounts(data, size, scopes.zoom), [size, size], (i) => tintColor(...at(i), 0.75));
  },
  spread(g, { data }) {
    const [w, h] = [240, 128];
    blankScope(g, w, h);
    g.globalCompositeOperation = 'lighter';
    spreadCounts(data).forEach((part, ch) => {
      g.fillStyle = `rgba(${CHANNEL_COLORS[ch].join()}, .75)`;
      part.forEach((n, i) => g.fillRect((i / 64) * w, h - n * h, w / 64, n * h));
    });
    g.globalCompositeOperation = 'source-over';
  },
};

// What the colors lie over: a cross, the line of skin, and a box for each pure color.
function drawColorGrid(g, size) {
  const mid = size / 2;
  blankScope(g, size, size, [0.5]);
  g.fillRect(mid, 0, 1, size);
  g.lineWidth = 1.5;
  g.strokeStyle = '#24243a';
  g.beginPath();
  g.arc(mid, mid, mid - 1, 0, 7);
  g.stroke();
  const [x, y] = colorPlace(224, 172, 140); // skin
  const far = mid / Math.hypot(x, y);
  g.strokeStyle = '#8a8aa6';
  g.beginPath();
  g.moveTo(mid, mid);
  g.lineTo(mid + x * far, mid - y * far);
  g.stroke();
  g.fillStyle = '#8a8aa6';
  g.font = '13px sans-serif';
  g.textAlign = 'center';
  for (const { name, at } of COLOR_TARGETS) {
    const [px, py] = [mid + at[0] * scopes.zoom * size, mid - at[1] * scopes.zoom * size];
    if (Math.hypot(px - mid, py - mid) > mid - 8) continue;
    g.strokeRect(px - 7, py - 7, 14, 14);
    g.fillText(name, px, py + (py < mid ? -11 : 22));
  }
}

function sayScopes() {
  const { picture, under } = scopes;
  if (!picture) return;
  $('scope-word').textContent = under ? colorWords(picture.data, picture.width, under) : lightVerdict(picture.data);
}

function drawScopes() {
  const picture = (scopes.picture = smallPicture());
  for (const cv of $('scope-views').querySelectorAll('canvas'))
    DRAW_SCOPE[cv.dataset.scope](cv.getContext('2d', { willReadFrequently: true }), picture);
  sayScopes();
}

// ---------- The panel ----------

function buildScopes() {
  $('scope-tabs').replaceChildren(
    ...Object.entries(SCOPES).map(([id, [name, about]]) => {
      const b = make('button', `tool toggle${scopes.on.includes(id) ? ' on' : ''}`, name);
      b.title = `${about}. Click to show or hide it`;
      b.addEventListener('click', () => toggleScope(id));
      return b;
    }),
  );
  $('scope-views').replaceChildren(...scopes.on.map(scopeView));
  scopes.drawn = -1;
}

// One scope, with its scale in percent beside it.
function scopeView(id) {
  const box = make('div', `scope-view ${id}`);
  const cv = id === 'color' ? sized(COLOR_SIZE, COLOR_SIZE) : sized(240, 128);
  cv.dataset.scope = id;
  cv.title = SCOPES[id][1];
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', `${SCOPES[id][0]} scope`);
  box.append(cv);
  if (id === 'color') {
    const zoom = make('button', 'tool scope-zoom', `${scopes.zoom}×`);
    zoom.title = 'Closer to the middle, or far enough out for the strongest colors';
    zoom.setAttribute('aria-label', `Size of the Color scope, ${scopes.zoom} times`);
    zoom.addEventListener('click', () => {
      scopes.zoom = COLOR_ZOOMS[(COLOR_ZOOMS.indexOf(scopes.zoom) + 1) % COLOR_ZOOMS.length];
      buildScopes();
    });
    box.append(zoom);
  } else if (id !== 'spread') {
    const scale = make('div', 'scope-scale');
    scale.append(...[100, 75, 50, 25, 0].map((n) => make('span', '', String(n))));
    box.prepend(scale);
  }
  return box;
}

// Shows or hides one; the last one stays.
function toggleScope(id) {
  const on = Object.keys(SCOPES).filter((s) => (s === id ? !scopes.on.includes(s) : scopes.on.includes(s)));
  if (!on.length) return;
  scopes.on = on;
  localStorage.setItem(SCOPES_KEY, JSON.stringify(on));
  buildScopes();
}

function scopeLoop(now) {
  requestAnimationFrame(scopeLoop);
  if (scopes.drawn === pictureCount || now - scopes.at < SCOPE_GAP || !$('scopes').offsetParent) return;
  scopes.drawn = pictureCount;
  scopes.at = now;
  drawScopes();
}

// With the mouse on the picture, the panel says which color is there.
$('frame').addEventListener('pointermove', (ev) => {
  const r = canvas.getBoundingClientRect();
  scopes.under = [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height];
  sayScopes();
});
$('frame').addEventListener('pointerleave', () => {
  scopes.under = null;
  sayScopes();
});

readScopes();
buildScopes();
requestAnimationFrame(scopeLoop);
