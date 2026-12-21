'use strict';
// The viewer: one canvas that shows either the Source (a clip from the media
// bin) or the Timeline (the edit), plus the scrub bar and transport buttons.
// Each mode is an object with play/pause/toggle/step/seek/time/duration/fps.

const canvas = $('canvas');
const ctx2d = canvas.getContext('2d', { alpha: false, desynchronized: true });

const view = { mode: 'timeline', modes: {} };

function sizeCanvas(w, h) {
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}

// Each picture is first put on its own small canvas, then layered onto the
// viewer with its opacity and motion (position, scale, rotation).
const layerCanvases = new Map();
function layerCanvas(key) {
  let c = layerCanvases.get(key);
  if (!c) { c = document.createElement('canvas'); layerCanvases.set(key, c); }
  if (c.width !== canvas.width || c.height !== canvas.height) { c.width = canvas.width; c.height = canvas.height; c.hasFrame = false; }
  return c;
}
function putFrame(key, frame) {
  const c = layerCanvas(key);
  if (frame.data.byteLength !== c.width * c.height * 4) return c; // from before a size change
  const px = new Uint8ClampedArray(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength);
  c.getContext('2d').putImageData(new ImageData(px, c.width, c.height), 0, 0);
  c.hasFrame = true;
  return c;
}
function forgetLayer(key) { layerCanvases.delete(key); }

const NO_FX = { x: 0, y: 0, scale: 100, rotation: 0, opacity: 100 };
const VIEWER_OUT = { canvas, ctx: ctx2d };
// Layers pictures onto `out`: the viewer, or the export's full-size canvas, so
// what you see is what you export. Everything here works in `out`, never in the
// viewer directly.
// layers: [{ canvas, alpha (0..1), clip, t (timeline time) }], bottom first, as
// layersAt gives them plus the picture. No clip means drawn as it is.
function composite(layers, out = VIEWER_OUT) {
  const g = out.ctx;
  const { width, height } = out.canvas;
  g.globalAlpha = 1;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#000';
  g.fillRect(0, 0, width, height);
  const k = width / project.w; // project pixels to output pixels
  for (const l of layers) {
    if (!l.canvas || !l.canvas.hasFrame) continue;
    const fx = l.clip ? l.clip.fx : NO_FX;
    const a = Math.max(0, Math.min(1, l.alpha * (fx.opacity / 100)));
    if (a <= 0) continue;
    g.globalAlpha = a;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.translate(width / 2 + fx.x * k, height / 2 + fx.y * k);
    g.rotate((fx.rotation * Math.PI) / 180);
    g.scale(fx.scale / 100, fx.scale / 100);
    // A layer may hold more detail than the output (export does this for
    // enlarged clips), so it is always drawn at the output's size.
    g.drawImage(l.canvas, -width / 2, -height / 2, width, height);
  }
  g.globalAlpha = 1;
  g.setTransform(1, 0, 0, 1, 0, 0);
}

// The Source viewer's single picture.
function draw(frame) {
  composite([{ canvas: putFrame('source', frame), alpha: 1 }]);
}

function drawBlack() { composite([]); }

// What the frame box shows: 'video' (the canvas), 'image', 'audio-only' or '' (empty text).
function viewerShow(what, emptyText) {
  const frame = $('frame');
  frame.className = `frame ${view.mode === 'timeline' ? PRESETS[project.preset].cls : ''} ${what || ''}`;
  if (emptyText) $('viewer-empty').textContent = emptyText;
}

function activeMode() { return view.modes[view.mode]; }

function setMode(name) {
  if (view.mode === name) return;
  const old = activeMode();
  if (old) { old.pause(); old.leave && old.leave(); }
  view.mode = name;
  $('tab-source').classList.toggle('active', name === 'source');
  $('tab-timeline').classList.toggle('active', name === 'timeline');
  activeMode().enter();
  refreshTransport();
}

function refreshTransport() {
  const m = activeMode();
  if (!m) return;
  const t = m.time();
  const d = m.duration();
  $('tc').textContent = timecode(t, m.fps());
  $('dur').textContent = timecode(d, m.fps());
  const pct = d ? Math.min(100, (t / d) * 100) : 0;
  $('scrub-fill').style.width = `${pct}%`;
  $('scrub-handle').style.left = `${pct}%`;
  $('scrub').classList.toggle('disabled', !d);
  // The marked in/out range, shaded on the scrub bar.
  const mk = m.marks ? m.marks() : { in: tl.markIn, out: tl.markOut };
  const range = $('scrub-range');
  if (d && (mk.in !== null || mk.out !== null)) {
    const a = (mk.in ?? 0) / d;
    const b = (mk.out ?? d) / d;
    range.style.left = `${a * 100}%`;
    range.style.width = `${Math.max(0, b - a) * 100}%`;
    range.style.display = 'block';
  } else range.style.display = 'none';
  $('play').textContent = m.playing() ? '❚❚' : '▶';
}

$('tab-source').addEventListener('click', () => setMode('source'));
$('tab-timeline').addEventListener('click', () => setMode('timeline'));
$('play').addEventListener('click', () => activeMode().toggle());
$('back').addEventListener('click', () => activeMode().step(-1));
$('fwd').addEventListener('click', () => activeMode().step(1));

const scrub = $('scrub');
function scrubTo(e) {
  const m = activeMode();
  const d = m.duration();
  if (!d) return;
  const r = scrub.getBoundingClientRect();
  m.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * d);
}
scrub.addEventListener('pointerdown', (e) => { scrub.setPointerCapture(e.pointerId); scrubTo(e); });
scrub.addEventListener('pointermove', (e) => { if (scrub.hasPointerCapture(e.pointerId)) scrubTo(e); });

// Exact frames for scrubbing and stepping: one decode at a time, newest request wins.
const exact = { busy: false, want: null };
async function requestExact(player, index, onFrame) {
  exact.want = { player, index, onFrame };
  if (exact.busy) return;
  exact.busy = true;
  while (exact.want) {
    const w = exact.want;
    exact.want = null;
    try {
      const f = await w.player.exactFrame(Math.max(0, w.index));
      w.onFrame(f);
    } catch (e) {
      setStatus(`Could not decode frame: ${e.message}`);
    }
  }
  exact.busy = false;
}

// ---------- Looking closer: zoom and pan the picture ----------
// Scroll on the picture to zoom in around the pointer, drag to look around,
// double-click (or H) to fit it again. Only the view changes, never the edit.
const viewZoom = {
  z: 1, x: 0, y: 0,
  apply() {
    if (this.z <= 1.001) { this.z = 1; this.x = 0; this.y = 0; }
    const f = $('frame');
    // Keep the picture covering the frame: no panning past its edges.
    const mx = (f.clientWidth * (this.z - 1)) / 2;
    const my = (f.clientHeight * (this.z - 1)) / 2;
    this.x = Math.max(-mx, Math.min(mx, this.x));
    this.y = Math.max(-my, Math.min(my, this.y));
    const tf = this.z === 1 ? '' : `translate(${this.x}px, ${this.y}px) scale(${this.z})`;
    for (const id of ['canvas', 'still']) $(id).style.transform = tf;
    f.classList.toggle('zoomed', this.z > 1);
    $('v-zoom').textContent = this.z === 1 ? 'Fit' : `${Math.round(this.z * 100)}%`;
  },
  // Zoom by factor k, keeping the point under (cx, cy) still.
  by(k, cx, cy) {
    const f = $('frame').getBoundingClientRect();
    const px = (cx ?? f.left + f.width / 2) - (f.left + f.width / 2);
    const py = (cy ?? f.top + f.height / 2) - (f.top + f.height / 2);
    const z = Math.max(1, Math.min(8, this.z * k));
    const r = z / this.z;
    this.x = px - (px - this.x) * r;
    this.y = py - (py - this.y) * r;
    this.z = z;
    this.apply();
  },
  fit() { this.z = 1; this.apply(); },
};

$('frame').addEventListener('wheel', (e) => {
  e.preventDefault();
  viewZoom.by(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY);
}, { passive: false });
let viewPan = null;
$('frame').addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || viewZoom.z === 1) return;
  $('frame').setPointerCapture(e.pointerId);
  viewPan = { x0: e.clientX, y0: e.clientY, x: viewZoom.x, y: viewZoom.y };
  $('frame').classList.add('panning');
});
$('frame').addEventListener('pointermove', (e) => {
  if (!viewPan) return;
  viewZoom.x = viewPan.x + (e.clientX - viewPan.x0);
  viewZoom.y = viewPan.y + (e.clientY - viewPan.y0);
  viewZoom.apply();
});
const endPan = () => { viewPan = null; $('frame').classList.remove('panning'); };
$('frame').addEventListener('pointerup', endPan);
$('frame').addEventListener('pointercancel', endPan);
$('frame').addEventListener('dblclick', () => viewZoom.fit());
$('v-zoom').addEventListener('click', () => (viewZoom.z === 1 ? viewZoom.by(2) : viewZoom.fit()));
$('v-zoom-in').addEventListener('click', () => viewZoom.by(1.5));
$('v-zoom-out').addEventListener('click', () => viewZoom.by(1 / 1.5));
window.addEventListener('resize', () => viewZoom.apply());
