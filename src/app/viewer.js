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

function draw(frame) {
  if (frame.data.byteLength !== canvas.width * canvas.height * 4) return; // from before a size change
  const px = new Uint8ClampedArray(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength);
  ctx2d.putImageData(new ImageData(px, canvas.width, canvas.height), 0, 0);
}

function drawBlack() {
  ctx2d.fillStyle = '#000';
  ctx2d.fillRect(0, 0, canvas.width, canvas.height);
}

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
