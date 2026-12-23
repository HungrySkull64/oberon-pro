'use strict';
// The viewer: one canvas that shows the edit ('timeline'), or one clip from the
// media bin while you look at it ('source'), plus the scrub bar and buttons.
// Each mode is an object with play/playAt/pause/toggle/step/seek/time/duration/fps.
const view = { mode: 'timeline', modes: {} };

function activeMode() {
  return view.modes[view.mode];
}

// What the frame box shows: 'video' (the canvas), 'image', 'audio-only' or '' (empty text).
function viewerShow(what, emptyText) {
  const frame = $('frame');
  frame.className = `frame ${what || ''}`;
  frame.style.setProperty('--shape', view.mode === 'timeline' ? project.w / project.h : 16 / 9);
  if (emptyText) $('viewer-empty').textContent = emptyText;
}

function setMode(name) {
  if (view.mode === name) return;
  const old = activeMode();
  if (old) {
    old.pause();
    old.leave && old.leave();
  }
  view.mode = name;
  $('viewer').classList.toggle('one-clip', name === 'source');
  $('viewer-tabs').classList.toggle('one-clip', name === 'source');
  activeMode().enter();
  guides.show();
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
  sayAs($('play'), m.playing() ? 'Pause' : 'Play');
  showPace();
}

$('back-to-edit').addEventListener('click', () => setMode('timeline'));
$('play').addEventListener('click', () => activeMode().toggle());
$('back').addEventListener('click', () => activeMode().step(-1));
$('fwd').addEventListener('click', () => activeMode().step(1));
$('mark-in').addEventListener('click', () => activeMode().markIn());
$('mark-out').addEventListener('click', () => activeMode().markOut());

// ---------- The scrub bar ----------

const scrub = $('scrub');

function scrubTo(e) {
  const m = activeMode();
  const d = m.duration();
  if (!d) return;
  const r = scrub.getBoundingClientRect();
  m.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * d);
  scrubSoundAt(m.time());
}

scrub.addEventListener('pointerdown', (e) => {
  scrub.setPointerCapture(e.pointerId);
  scrubTo(e);
});
scrub.addEventListener('pointermove', (e) => {
  if (scrub.hasPointerCapture(e.pointerId)) scrubTo(e);
});
scrub.addEventListener('lostpointercapture', () => endScrubSound());

// ---------- Exact frames ----------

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
