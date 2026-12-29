'use strict';
// Exporting while you keep editing, seen from the editor: hands a copy of the project to a
// hidden window (src/main/export-helper.js), and shows on the Export button how far that is.
// Pressing the button then opens the Export window on it.
const BACKGROUND_KEY = 'export-background';
const background = {
  on: localStorage.getItem(BACKGROUND_KEY) === 'on', // the option in the Export window
  news: null, // the last the hidden window told: { stage, ... }, until its end was seen
  stopping: false,
};

const isExportingBehind = () => background.news?.stage === 'busy';

// ---------- The option ----------

function renderBackgroundOption() {
  $('ex-background').checked = background.on;
  $('ex-warning').hidden = !background.on;
}

$('ex-background').addEventListener('change', (e) => {
  background.on = e.target.checked;
  localStorage.setItem(BACKGROUND_KEY, background.on ? 'on' : 'off');
  renderBackgroundOption();
  if (background.on) $('ex-warning').scrollIntoView({ block: 'nearest' });
});

// ---------- Starting ----------

// `what`: { set, wanted, from, to }, as makeFile takes it. `job` can still be stopped here.
async function exportBehind(what, job) {
  await subjectsFound(job); // they are looked for in this window
  await shakeFound(job); // and so is this
  if (job.stopped) throw new ExportStopped();
  // Songs that blend are brought to one loudness by their waveforms, which projects don't hold.
  const peaks = media.filter((m) => m.peaks).map((m) => [m.path, m.peaks]);
  background.stopping = false;
  await ob.background.start({ ...what, data: packWork(), peaks });
  showNews({ stage: 'busy', p: 0, text: 'Starting…', left: '' });
}

// ---------- How it goes ----------

const BEHIND_WORDS = { done: 'Video ready', failed: 'Export failed' };

function renderExportButton() {
  const { news } = background;
  const b = $('do-export');
  const busy = isExportingBehind();
  b.textContent = !news ? 'Export' : busy ? `Exporting ${Math.floor(news.p * 100)}%` : BEHIND_WORDS[news.stage];
  b.classList.toggle('behind', busy);
  b.style.setProperty('--done', busy ? `${news.p * 100}%` : '');
  b.title = !news
    ? 'Export the finished video (Ctrl+M)'
    : busy
      ? `${news.left || news.text}. Click to see it or stop it`
      : 'Click to see how it went';
}

// Fills in the Export window with the news, on the page for its stage.
function renderNews() {
  const { stage, p, text, left, result, file, error } = background.news;
  if (stage === 'busy') {
    $('ex-picture').hidden = true;
    showExportBar(p, background.stopping ? 'Stopping…' : text, left);
  } else if (stage === 'done') showExportResult(result, file);
  else $('ex-error').textContent = error;
  $('ex-behind').hidden = $('ex-keep').hidden = stage !== 'busy';
  if ($('export').dataset.stage !== stage) exportStage(stage);
}

function showNews(news) {
  const seen = background.news && !$('export').hidden && !exp.job;
  background.news = news.stage === 'stopped' ? null : news;
  renderExportButton();
  if (news.stage === 'stopped') {
    if (seen) {
      exportStage('setup');
      renderExport();
    }
  } else if (seen) renderNews();
  else if (news.stage === 'done')
    setStatusHint(
      news.isBroken
        ? 'Your video is ready, but a file in it ended too soon. Press Video ready to see which'
        : 'Your video is ready. Press Video ready to see it',
    );
  else if (news.stage === 'failed') setStatusHint('The export failed. Press Export failed to see why');
}

// Its end was seen, so the button is for exporting again.
function forgetNews() {
  if (isExportingBehind()) return;
  background.news = null;
  renderExportButton();
}

function stopBehind() {
  background.stopping = true;
  $('ex-what').textContent = 'Stopping…';
  ob.background.stop();
}

ob.background.onNews(showNews);
