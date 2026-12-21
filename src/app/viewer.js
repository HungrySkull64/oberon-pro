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
// layers: [{ canvas, alpha (0..1), fx }], bottom first.
function composite(layers) {
  ctx2d.globalAlpha = 1;
  ctx2d.setTransform(1, 0, 0, 1, 0, 0);
  ctx2d.fillStyle = '#000';
  ctx2d.fillRect(0, 0, canvas.width, canvas.height);
  const k = canvas.width / project.w; // project pixels to preview pixels
  for (const l of layers) {
    if (!l.canvas || !l.canvas.hasFrame) continue;
    const fx = l.fx || NO_FX;
    const a = Math.max(0, Math.min(1, l.alpha * (fx.opacity / 100)));
    if (a <= 0) continue;
    ctx2d.globalAlpha = a;
    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
    ctx2d.translate(canvas.width / 2 + fx.x * k, canvas.height / 2 + fx.y * k);
    ctx2d.rotate((fx.rotation * Math.PI) / 180);
    ctx2d.scale(fx.scale / 100, fx.scale / 100);
    ctx2d.drawImage(l.canvas, -canvas.width / 2, -canvas.height / 2);
  }
  ctx2d.globalAlpha = 1;
  ctx2d.setTransform(1, 0, 0, 1, 0, 0);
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
