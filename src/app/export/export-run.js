'use strict';
// Running an export: choose where to save, show how far it is, stop, and say how
// it went. The rendering itself is in render.js.
function stopExport() {
  if (!exp.job) return;
  exp.job.stopped = true;
  $('ex-what').textContent = 'Stopping…';
}

function fileSize(bytes) {
  return bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(1)} GB`
    : bytes >= 1e6
      ? `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`
      : `${Math.ceil(bytes / 1e3)} KB`;
}

// Shows progress a few times a second, with the frame being written.
function exportProgress(p, what, canvas) {
  const job = exp.job;
  const now = performance.now();
  if (job.stopped || (now - job.shown < 150 && p < 1 && what === job.doing)) return;
  job.shown = now;
  job.doing = what;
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
  localStorage.setItem('export-settings', JSON.stringify(exp.set));
  const job = { stopped: false, started: performance.now(), shown: 0, progress: exportProgress };
  exp.job = job; // also keeps the window from closing under the Save dialog
  let begun = false;
  try {
    const file = await wc.chooseExport({ name: exp.name || (work.file ? work.name : 'My edit'), ext: f.ext });
    if (!file) {
      exp.job = null;
      return;
    }
    const paths = await wc.beginExport([...new Set(tl.clips.map((c) => c.m.path))]);
    begun = true;
    job.began = job.started = performance.now();
    const size = exportSize(project.w, project.h, exp.set.size);
    const pic = $('ex-picture');
    const k = 200 / Math.max(size.w, size.h);
    pic.hidden = !f.video;
    pic.width = Math.round(size.w * k * 2);
    pic.height = Math.round(size.h * k * 2);
    $('ex-fill').style.width = '0';
    $('ex-left').textContent = '';
    $('ex-what').textContent = 'Starting…';
    exportStage('busy');
    await renderToFile(
      { ...exp.set, ...paths, size, rate: parseRate(exp.set.rate === 'project' ? project.rate : exp.set.rate) },
      from,
      to,
      job,
    );
    begun = false;
    const done = await wc.endExport(true);
    const took = madeText((performance.now() - job.began) / 1000, job.encoder);
    $('ex-result').textContent =
      `${done.name} · ${fileSize(done.bytes)}\n${took}${job.gaveUp ? ', after the graphics card gave up' : ''}`;
    $('ex-result').title = done.file;
    exp.job = null;
    exportStage('done');
    $('ex-show').focus();
  } catch (e) {
    if (begun) await wc.endExport(false).catch(() => {});
    exp.job = null;
    if (e instanceof ExportStopped) {
      exportStage('setup');
      renderExport();
      return;
    }
    // Electron puts its own words in front of errors from the app process.
    $('ex-error').textContent = errorText(e);
    exportStage('failed');
  }
}

$('ex-go').addEventListener('click', startExport);
$('ex-stop').addEventListener('click', stopExport);
$('ex-show').addEventListener('click', () => wc.showExport());
$('ex-play').addEventListener('click', () => wc.playExport());
wc.onExportStop(stopExport);
