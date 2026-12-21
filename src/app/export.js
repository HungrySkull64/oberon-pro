'use strict';
// The Export window: pick a preset or your own settings, choose where to save,
// then watch it go. The rendering itself is in render.js.

const EXPORT_DEFAULTS = { ...EXPORT_PRESETS[0].set };
const exp = { set: { ...EXPORT_DEFAULTS }, range: 'all', job: null };

function loadExportSettings() {
  try {
    const s = JSON.parse(localStorage.getItem('export') || '{}');
    for (const [key, list] of [['format', EXPORT_FORMATS], ['size', EXPORT_SIZES], ['rate', EXPORT_RATES], ['quality', EXPORT_QUALITIES]]) {
      if (Object.hasOwn(list, s[key])) exp.set[key] = s[key];
    }
  } catch { /* first time, or unreadable: keep the defaults */ }
}

// What will be exported: the marked In-Out range, or everything.
function exportRange() {
  const end = tlDuration();
  if (exp.range !== 'marks') return { from: 0, to: end };
  return { from: Math.min(tl.markIn ?? 0, end), to: Math.min(tl.markOut ?? end, end) };
}

function fillSelect(id, options, value) {
  $(id).replaceChildren(...Object.entries(options).map(([v, o]) => new Option(o.label || o, v)));
  $(id).value = value;
}

function renderExport() {
  const s = exp.set;
  const f = EXPORT_FORMATS[s.format];
  const sizes = Object.fromEntries(Object.entries(EXPORT_SIZES).map(([k, name]) => {
    const { w, h } = exportSize(project.w, project.h, +k);
    return [k, `${name} (${w}×${h})`];
  }));
  fillSelect('ex-format', EXPORT_FORMATS, s.format);
  fillSelect('ex-size', sizes, s.size);
  fillSelect('ex-rate', EXPORT_RATES, s.rate);
  fillSelect('ex-quality', EXPORT_QUALITIES, s.quality);
  $('ex-size-row').hidden = $('ex-rate-row').hidden = !f.video;
  $('ex-quality-row').hidden = !f.quality;
  const marked = tl.markIn !== null || tl.markOut !== null;
  $('ex-range-row').hidden = !marked;
  $('ex-range').value = exp.range;
  for (const b of $('ex-presets').children) {
    const p = EXPORT_PRESETS.find((x) => x.id === b.dataset.id);
    b.classList.toggle('on', Object.keys(p.set).every((k) => p.set[k] === s[k]));
  }
  const { from, to } = exportRange();
  const empty = !(to > from);
  const social = $('ex-presets').querySelector('[data-id="social"]').classList.contains('on');
  $('ex-note').textContent = !tl.clips.length ? 'Put a clip on the timeline first.'
    : empty ? 'The marked range is empty.'
      : `${timecode(to - from, project.fps).slice(0, 8)} long${social && project.w > project.h ? '. Your project is wide; for a vertical video, switch it to 9:16 Vertical first.' : ''}`;
  $('ex-go').disabled = empty;
}

// 'setup', 'busy', 'done' or 'failed'.
function exportStage(stage) {
  $('export').dataset.stage = stage;
  $('ex-title').textContent = { setup: 'Export', busy: 'Exporting', done: 'Your video is ready', failed: 'Export failed' }[stage];
}

function openExport() {
  if (exp.job || !$('export').hidden) return;
  activeMode().pause();
  exp.range = tl.markIn !== null || tl.markOut !== null ? 'marks' : 'all';
  exportStage('setup');
  renderExport();
  $('export').hidden = false;
  // Nothing behind the window can be clicked, tabbed to or edited meanwhile.
  for (const el of document.body.children) if (el !== $('export')) el.inert = true;
  $('ex-go').focus();
}

function closeExport() {
  if (exp.job) return;
  $('export').hidden = true;
  for (const el of document.body.children) el.inert = false;
}

function stopExport() {
  if (!exp.job) return;
  exp.job.stopped = true;
  $('ex-what').textContent = 'Stopping…';
}

function fileSize(bytes) {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB` : `${Math.ceil(bytes / 1e3)} KB`;
}

// Shows progress a few times a second, with the frame being written.
function exportProgress(p, what, canvas) {
  const job = exp.job;
  const now = performance.now();
  if (job.stopped || (now - job.shown < 150 && p < 1)) return;
  job.shown = now;
  $('ex-fill').style.width = `${p * 100}%`;
  $('ex-what').textContent = `${what} · ${Math.floor(p * 100)}%`;
  $('ex-left').textContent = timeLeft((now - job.started) / 1000, p);
  wc.exportProgress(p);
  const pic = $('ex-picture');
  if (canvas) pic.getContext('2d').drawImage(canvas, 0, 0, pic.width, pic.height);
}

async function startExport() {
  const { from, to } = exportRange();
  if (exp.job || !(to > from)) return;
  const f = EXPORT_FORMATS[exp.set.format];
  localStorage.setItem('export', JSON.stringify(exp.set));
  const job = { stopped: false, started: performance.now(), shown: 0, progress: exportProgress };
  exp.job = job; // also keeps the window from closing under the Save dialog
  let begun = false;
  try {
    const file = await wc.chooseExport({ name: 'My edit', ext: f.ext });
    if (!file) { exp.job = null; return; }
    const paths = await wc.beginExport([...new Set(tl.clips.map((c) => c.m.path))]);
    begun = true;
    job.started = performance.now();
    const size = exportSize(project.w, project.h, +exp.set.size);
    const pic = $('ex-picture');
    const k = 200 / Math.max(size.w, size.h);
    pic.hidden = !f.video;
    pic.width = Math.round(size.w * k * 2);
    pic.height = Math.round(size.h * k * 2);
    $('ex-fill').style.width = '0';
    $('ex-left').textContent = '';
    $('ex-what').textContent = 'Starting…';
    exportStage('busy');
    await renderToFile({ ...exp.set, ...paths, size, rate: parseRate(exp.set.rate) }, from, to, job);
    begun = false;
    const done = await wc.endExport(true);
    $('ex-result').textContent = `${done.name} · ${fileSize(done.bytes)}`;
    $('ex-result').title = done.file;
    exp.job = null;
    exportStage('done');
    $('ex-show').focus();
  } catch (e) {
    if (begun) await wc.endExport(false).catch(() => {});
    exp.job = null;
    if (e instanceof ExportStopped) { exportStage('setup'); renderExport(); return; }
    // Electron puts its own words in front of errors from the app process.
    $('ex-error').textContent = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    exportStage('failed');
  }
}

for (const p of EXPORT_PRESETS) {
  const b = document.createElement('button');
  b.className = 'ex-chip';
  b.dataset.id = p.id;
  b.textContent = p.label;
  b.addEventListener('click', () => { exp.set = { ...p.set }; renderExport(); });
  $('ex-presets').append(b);
}
for (const key of ['format', 'size', 'rate', 'quality']) {
  $(`ex-${key}`).addEventListener('change', (e) => { exp.set[key] = e.target.value; renderExport(); });
}
$('ex-range').addEventListener('change', (e) => { exp.range = e.target.value; renderExport(); });
$('do-export').addEventListener('click', openExport);
$('ex-go').addEventListener('click', startExport);
$('ex-stop').addEventListener('click', stopExport);
$('ex-back').addEventListener('click', () => { exportStage('setup'); renderExport(); });
$('ex-show').addEventListener('click', () => wc.showExport());
$('ex-play').addEventListener('click', () => wc.playExport());
for (const b of document.querySelectorAll('#export .ex-close')) b.addEventListener('click', closeExport);
wc.onExportStop(stopExport);

// While the Export window is open the editor's shortcuts are off.
window.addEventListener('keydown', (e) => {
  if ($('export').hidden) return;
  e.stopImmediatePropagation();
  if (e.key === 'Escape') closeExport();
}, true);

loadExportSettings();
