'use strict';
// The editor window. For now: import by drag and drop or the button, a media bin,
// and a simple preview. In step 2 the preview moves onto the Rust engine.
const $ = (id) => document.getElementById(id);
const VIDEO = /\.(mp4|mov|m4v|mkv|webm|avi|wmv|mts|m2ts|mpg|mpeg)$/i;
const AUDIO = /\.(mp3|wav|flac|ogg|opus|m4a|aac|aif|aiff)$/i;
const IMAGE = /\.(png|jpe?g|gif|webp)$/i;
const PRESETS = {
  '16:9': { w: 1920, h: 1080, cls: '' },
  '9:16': { w: 1080, h: 1920, cls: 'portrait' },
  '1:1': { w: 1080, h: 1080, cls: 'square' },
};
const FPS = 30;

const media = [];
const preview = $('preview');

function kindOf(p) {
  if (VIDEO.test(p)) return 'video';
  if (AUDIO.test(p)) return 'audio';
  if (IMAGE.test(p)) return 'image';
  return null;
}

function timecode(sec) {
  const f = Math.floor((sec || 0) * FPS);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(f / (3600 * FPS)))}:${pad(Math.floor(f / (60 * FPS)) % 60)}:${pad(Math.floor(f / FPS) % 60)}:${pad(f % FPS)}`;
}

function addMedia(paths) {
  for (const p of paths) {
    const kind = kindOf(p);
    if (!kind || media.some((m) => m.path === p)) continue;
    media.push({ path: p, name: p.split(/[\\/]/).pop(), kind });
  }
  renderBin();
}

function renderBin() {
  const list = $('bin-list');
  list.replaceChildren();
  media.forEach((m, i) => {
    const li = document.createElement('li');
    const icon = document.createElement('span');
    icon.className = 'kind';
    icon.textContent = { video: '▣', audio: '♪', image: '◩' }[m.kind];
    li.append(icon, document.createTextNode(m.name));
    li.title = m.path;
    li.addEventListener('click', () => select(i));
    list.append(li);
  });
  $('bin').classList.toggle('has-media', media.length > 0);
}

function select(i) {
  [...$('bin-list').children].forEach((li, j) => li.classList.toggle('selected', i === j));
  const m = media[i];
  if (m.kind === 'image') return;
  preview.src = 'file:///' + m.path.replace(/\\/g, '/').replace(/^\/+/, '').split('/')
    .map((part, i) => (i === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part))).join('/');
  $('frame').classList.add('loaded');
}

function togglePlay() {
  if (!preview.src) return;
  if (preview.paused) preview.play(); else preview.pause();
}

preview.addEventListener('timeupdate', () => { $('tc').textContent = timecode(preview.currentTime); });
preview.addEventListener('loadedmetadata', () => { $('dur').textContent = timecode(preview.duration); });
preview.addEventListener('play', () => { $('play').textContent = '❚❚'; });
preview.addEventListener('pause', () => { $('play').textContent = '▶'; });
$('play').addEventListener('click', togglePlay);

async function importMedia() { addMedia(await window.wavecut.pickMedia()); }
$('import').addEventListener('click', importMedia);

// Drag and drop anywhere in the window.
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('bin').classList.add('dragging'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('bin').classList.remove('dragging'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('bin').classList.remove('dragging');
  addMedia([...e.dataTransfer.files].map((f) => window.wavecut.pathForFile(f)).filter(Boolean));
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  if (e.ctrlKey && e.key.toLowerCase() === 'i') { e.preventDefault(); importMedia(); }
});

$('preset').addEventListener('change', (e) => {
  const p = PRESETS[e.target.value];
  $('frame').className = 'frame ' + p.cls + (preview.src ? ' loaded' : '');
  $('format').textContent = `${p.w}×${p.h} · ${FPS} fps`;
});

// Ruler: a label every 5 seconds at 20 px per second.
for (let s = 0; s <= 300; s += 5) {
  const t = document.createElement('span');
  t.style.left = `${s * 20}px`;
  t.textContent = timecode(s).slice(3, 8);
  $('ruler').append(t);
}

window.wavecut.engineInfo().then((info) => {
  $('engine').textContent = info.error ? `Engine not loaded: run "npm run engine" (${info.error})` : `Engine ${info.version}`;
});
