'use strict';
// The Export window: pick a preset or your own settings. Running the export is
// in export-run.js.
const EXPORT_DEFAULTS = { ...EXPORT_PRESETS[0].set, encoder: 'card' };
const exp = { set: { ...EXPORT_DEFAULTS }, range: 'all', job: null };

function loadExportSettings() {
  try {
    const s = JSON.parse(localStorage.getItem('export-settings') || '{}');
    for (const [key, list] of [
      ['format', EXPORT_FORMATS],
      ['size', EXPORT_SIZES],
      ['rate', { project: true, ...EXPORT_RATES }],
      ['quality', EXPORT_QUALITIES],
      ['encoder', EXPORT_ENCODERS],
    ]) {
      if (Object.hasOwn(list, s[key])) exp.set[key] = s[key];
    }
  } catch {
    /* first time, or unreadable: keep the defaults */
  }
}

const keepExportSettings = () => localStorage.setItem('export-settings', JSON.stringify(exp.set));

const hasMarks = () => tl.markIn !== null || tl.markOut !== null;
const partOf = (range) => exportPart(range, tl.markIn, tl.markOut, tlDuration());
// What will be exported.
const exportRange = () => partOf(exp.range);

// The choice at the top: everything, or only what's between In and Out, with
// the times of each and a strip showing where on the timeline it is.
function renderExportRange() {
  const marked = hasMarks();
  for (const r of document.querySelectorAll('#ex-ranges input')) {
    r.checked = r.value === exp.range;
    r.disabled = r.value === 'marks' && !marked;
  }
  const time = (t) => timecode(t, project.fps).slice(t < 3600 ? 3 : 0);
  const end = tlDuration();
  const marks = partOf('marks');
  $('ex-all-time').textContent = `${time(end)} long\nStart to end`;
  $('ex-marks-time').textContent = marked
    ? `${time(Math.max(0, marks.to - marks.from))} long\n${time(marks.from)} to ${time(marks.to)}`
    : 'Press I and O on the timeline to mark one';
  const { from, to } = exportRange();
  $('ex-strip-part').style.left = `${end ? (from / end) * 100 : 0}%`;
  $('ex-strip-part').style.width = `${end ? Math.max(0, (to - from) / end) * 100 : 0}%`;
  $('ex-go').textContent = exp.range === 'marks' ? 'Export marked part' : 'Export whole timeline';
}

function renderExport() {
  const s = exp.set;
  const f = EXPORT_FORMATS[s.format];
  const sizes = Object.fromEntries(
    Object.entries(EXPORT_SIZES).map(([k, name]) => {
      const { w, h } = exportSize(project.w, project.h, k);
      return [k, `${name} (${w}×${h})`];
    }),
  );
  fillSelect('ex-format', EXPORT_FORMATS, s.format);
  fillSelect('ex-size', sizes, s.size);
  fillSelect('ex-rate', { project: `Same as project (${rateLabel(project.fps)})`, ...EXPORT_RATES }, s.rate);
  fillSelect('ex-quality', EXPORT_QUALITIES, s.quality);
  fillSelect('ex-encoder', EXPORT_ENCODERS, s.encoder);
  $('ex-encoder-row').hidden = !f.card;
  $('ex-size-row').hidden = $('ex-rate-row').hidden = !f.video;
  $('ex-quality-row').hidden = !f.quality;
  for (const b of $('ex-presets').children) {
    const p = EXPORT_PRESETS.find((x) => x.id === b.dataset.id);
    showPressed(
      b,
      Object.keys(p.set).every((k) => p.set[k] === s[k]),
    );
  }
  renderExportRange();
  renderExportPlace();
  renderBackgroundOption();
  const { from, to } = exportRange();
  const empty = !(to > from);
  const social = $('ex-presets').querySelector('[data-id="social"]').classList.contains('on');
  $('ex-note').textContent = !tl.clips.length
    ? 'Put a clip on the timeline first.'
    : empty
      ? 'The marked part is empty.'
      : social && project.w > project.h
        ? 'Your project is wide. For a vertical video, switch it to 9:16 Vertical first.'
        : '';
  $('ex-go').disabled = empty;
}

// ---------- Opening and closing ----------

// 'setup', 'busy', 'done' or 'failed'.
function exportStage(stage) {
  $('export').dataset.stage = stage;
  $('ex-title').textContent = {
    setup: 'Export',
    busy: 'Exporting',
    done: 'Your video is ready',
    failed: 'Export failed',
  }[stage];
}

// The project's name, and the sequence's if there are more.
const exportName = () => (work.file ? work.name : 'My edit') + (sequences.length > 1 ? ` - ${stage.now.name}` : '');

// What Enter presses when the window opens on an export that ran in the background.
const FIRST_BUTTON = { busy: 'ex-keep', done: 'ex-show', failed: 'ex-back' };

// name: what to call the file, instead of the project's name.
function openExport(name = null) {
  if (exp.job || !$('export').hidden) return;
  activeMode().pause();
  $('ex-name').value = name || exportName();
  exp.range = hasMarks() ? 'marks' : 'all';
  if (background.news) renderNews();
  else {
    exportStage('setup');
    renderExport();
  }
  $('export').hidden = false;
  blockBehind($('export'), true);
  $(background.news ? FIRST_BUTTON[background.news.stage] : 'ex-go').focus();
}

function closeExport() {
  if (exp.job) return;
  document.activeElement?.blur(); // or the next key could still land in here
  $('export').hidden = true;
  blockBehind($('export'), false);
  forgetNews();
}

// ---------- Controls ----------

for (const p of EXPORT_PRESETS) {
  const b = make('button', 'ex-chip');
  b.dataset.id = p.id;
  b.textContent = p.label;
  b.addEventListener('click', () => {
    exp.set = { ...exp.set, ...p.set };
    renderExport();
  });
  $('ex-presets').append(b);
}

for (const key of ['format', 'size', 'rate', 'quality', 'encoder']) {
  $(`ex-${key}`).addEventListener('change', (e) => {
    exp.set[key] = e.target.value;
    renderExport();
  });
}

$('ex-ranges').addEventListener('change', (e) => {
  exp.range = e.target.value;
  renderExport();
});
$('do-export').addEventListener('click', () => openExport());
$('ex-back').addEventListener('click', () => {
  forgetNews();
  exportStage('setup');
  renderExport();
});

for (const b of document.querySelectorAll('#export .ex-close')) b.addEventListener('click', closeExport);

window.addEventListener(
  'keydown',
  (e) => {
    if ($('export').hidden) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') closeExport();
  },
  true,
);

loadExportSettings();
