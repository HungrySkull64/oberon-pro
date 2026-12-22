'use strict';
// The Scopes panel: the preview's brightness and colors as graphs, to grade by more
// than the eye. The sums are in scope-sums.js.

const SCOPES = {
  wave: ['Light', 'How bright the picture is from left to right: black at the bottom, white at the top'],
  rgb: ['RGB', 'The same for red, green and blue. In a neutral picture the three are alike'],
  color: ['Color', 'Which colors there are, stronger further out. Skin of any tone lies along the line'],
  spread: ['Spread', 'How much of the picture is dark, on the left, to bright, on the right'],
};
const SCOPE_GAP = 80; // ms between drawings while the picture changes
const SCOPE_PIXELS = 240; // the longer side of the copy they are worked out from
const SCOPES_KEY = 'wavecut.scopes';
const CHANNEL_COLORS = [
  [255, 90, 90],
  [80, 220, 130],
  [90, 140, 255],
];

const scopes = { on: ['wave', 'color'], drawn: -1, at: 0, copy: null };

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

const DRAW_SCOPE = {
  wave(g, { data, width }) {
    const [w, h] = [240, 128];
    blankScope(g, w, h);
    glowCounts(g, waveCounts(data, width, w, h, brightness), [w, h], [200, 240, 230]);
  },
  rgb(g, { data, width }) {
    const [w, h] = [80, 128];
    blankScope(g, w * 3, h);
    CHANNEL_COLORS.forEach((color, ch) => {
      const counts = waveCounts(data, width, w - 2, h, (px, i) => px[i + ch]);
      glowCounts(g, counts, [w - 2, h], color, ch * w + 1);
    });
  },
  color(g, { data }) {
    const size = 160;
    blankScope(g, size, size, [0.5]);
    g.fillRect(size / 2, 0, 1, size);
    g.strokeStyle = '#24243a';
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2 - 1, 0, 7);
    g.stroke();
    const [x, y] = colorPlace(224, 172, 140); // skin
    const far = size / 2 / Math.hypot(x, y);
    g.strokeStyle = '#8a8aa6';
    g.beginPath();
    g.moveTo(size / 2, size / 2);
    g.lineTo(size / 2 + x * far, size / 2 - y * far);
    g.stroke();
    const at = (i) => [((i % size) / size) * 2 - 1, 1 - (Math.floor(i / size) / size) * 2];
    glowCounts(g, colorCounts(data, size), [size, size], (i) => tintColor(...at(i), 0.75));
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

function drawScopes() {
  const picture = smallPicture();
  for (const cv of $('scope-views').querySelectorAll('canvas'))
    DRAW_SCOPE[cv.dataset.scope](cv.getContext('2d', { willReadFrequently: true }), picture);
  $('scope-word').textContent = lightVerdict(picture.data);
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
  $('scope-views').replaceChildren(
    ...scopes.on.map((id) => {
      const cv = id === 'color' ? sized(160, 160) : sized(240, 128);
      cv.dataset.scope = id;
      cv.title = SCOPES[id][1];
      return cv;
    }),
  );
  scopes.drawn = -1;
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

readScopes();
buildScopes();
requestAnimationFrame(scopeLoop);
