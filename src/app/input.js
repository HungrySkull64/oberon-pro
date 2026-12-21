'use strict';
// Mouse, keyboard and drag and drop, then start-up.
// ---------- Input ----------

$('import').addEventListener('click', importMedia);
$('play').addEventListener('click', togglePlay);
$('back').addEventListener('click', () => step(-1));
$('fwd').addEventListener('click', () => step(1));

const scrub = $('scrub');
function scrubTo(e) {
  if (!T.clip || !T.clip.duration) return;
  const r = scrub.getBoundingClientRect();
  seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * T.clip.duration);
}
scrub.addEventListener('pointerdown', (e) => { scrub.setPointerCapture(e.pointerId); scrubTo(e); });
scrub.addEventListener('pointermove', (e) => { if (scrub.hasPointerCapture(e.pointerId)) scrubTo(e); });

let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('bin').classList.add('dragging'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('bin').classList.remove('dragging'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('bin').classList.remove('dragging');
  addMedia([...e.dataTransfer.files].map((f) => wc.pathForFile(f)).filter(Boolean));
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return;
  const k = e.key;
  if (k === ' ') { e.preventDefault(); togglePlay(); } else if (k === 'k' || k === 'K') pause();
  else if (k === 'l' || k === 'L') play();
  else if (k === 'ArrowLeft') { e.preventDefault(); step(e.shiftKey ? -Math.round(fps()) : -1); } else if (k === 'ArrowRight') { e.preventDefault(); step(e.shiftKey ? Math.round(fps()) : 1); } else if (k === 'Home') seek(0);
  else if (k === 'End' && T.clip) seek(lastFrame() / fps() + 1e-6);
  else if (e.ctrlKey && k.toLowerCase() === 'i') { e.preventDefault(); importMedia(); }
});

$('preset').addEventListener('change', (e) => {
  project = PRESETS[e.target.value];
  const mode = ['video', 'image', 'audio-only'].find((c) => $('frame').classList.contains(c));
  viewerMode(mode);
  $('format').textContent = `${project.w}×${project.h} · 30 fps`;
});

// Ruler: a label every 5 seconds at 20 px per second (the timeline arrives in step 3).
for (let s = 0; s <= 300; s += 5) {
  const t = document.createElement('span');
  t.style.left = `${s * 20}px`;
  t.textContent = timecode(s).slice(3, 8);
  $('ruler').append(t);
}

const info = wc.engineInfo();
setStatus(info.error ? `Engine not loaded: run "npm run engine" (${info.error})` : `Engine ${info.version}`);

// For tests and debugging from the dev tools.
window.__wavecut = { addMedia, select, play, pause, seek, step, state: T };
