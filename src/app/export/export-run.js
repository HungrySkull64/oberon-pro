'use strict';
// Running an export: show how far it is, stop, and say how
// it went. The rendering itself is in render.js.
function stopExport() {
  if (!exp.job && isExportingBehind()) stopBehind();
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

function showExportBar(p, text, left) {
  $('ex-fill').style.width = `${p * 100}%`;
  $('ex-what').textContent = text;
  $('ex-left').textContent = left;
}

function showExportResult(result, file) {
  $('ex-result').textContent = result;
  $('ex-result').title = file;
}

// What to say about a job's progress, a few times a second; null in between.
function exportNews(job, p, what) {
  const now = performance.now();
  if (job.stopped || (now - job.shown < 150 && p < 1 && what === job.doing)) return null;
  job.shown = now;
  job.doing = what;
  return { text: `${what} · ${Math.floor(p * 100)}%`, left: timeLeft((now - job.started) / 1000, p) };
}

// Shows progress, with the frame being written.
function exportProgress(p, what, canvas) {
  const news = exportNews(exp.job, p, what);
  if (!news) return;
  showExportBar(p, news.text, news.left);
  ob.exportProgress(p);
  const pic = $('ex-picture');
  if (canvas) pic.getContext('2d').drawImage(canvas, 0, 0, pic.width, pic.height);
}

// Exports [from, to) of the timeline. `set` is what was chosen, `wanted` where it goes.
// `begun` is called once the file can be written. Gives { result, file } to show, and
// whether a file ended too soon (broken-off.js).
async function makeFile({ set, wanted, from, to }, job, begun) {
  const paths = await ob.beginExport(wanted, filesUsed(tl.clips));
  try {
    job.began = job.started = performance.now();
    begun?.();
    await subjectsFound(job);
    await shakeFound(job);
    const size = exportSize(project.w, project.h, set.size);
    const rate = parseRate(set.rate === 'project' ? project.rate : set.rate);
    await renderToFile({ ...set, ...paths, size, rate }, from, to, job);
  } catch (e) {
    await ob.endExport(false).catch(() => {});
    throw e;
  }
  const done = await ob.endExport(true);
  const took = madeText((performance.now() - job.began) / 1000, job.encoder);
  const gaveUp = job.gaveUp ? ', after the graphics card gave up' : '';
  const broken = brokenOffText();
  const result = `${done.name} · ${fileSize(done.bytes)}\n${took}${gaveUp}${broken && `\n\n${broken}`}`;
  return { result, file: done.file, isBroken: !!broken };
}

// An empty bar, and room for the picture.
function showExportStart() {
  const size = exportSize(project.w, project.h, exp.set.size);
  const pic = $('ex-picture');
  const k = 200 / Math.max(size.w, size.h);
  pic.hidden = background.on || !EXPORT_FORMATS[exp.set.format].video;
  pic.width = Math.round(size.w * k * 2);
  pic.height = Math.round(size.h * k * 2);
  $('ex-behind').hidden = $('ex-keep').hidden = true;
  showExportBar(0, 'Starting…', '');
  exportStage('busy');
}

async function startExport() {
  const { from, to } = exportRange();
  if (exp.job || !(to > from)) return;
  keepExportSettings();
  const job = { stopped: false, started: performance.now(), shown: 0, progress: exportProgress };
  $('ex-error').textContent = ''; // of an earlier try
  exp.job = job;
  try {
    if (!exportTo.folder) await renderExportPlace(); // clicked before it was known
    const what = { set: { ...exp.set }, wanted: wantedFile(), from, to };
    if (background.on) {
      showExportStart();
      await exportBehind(what, job);
      exp.job = null;
      closeExport();
      setStatusHint("Exporting. Keep editing: changes you make now won't be in that video");
      return;
    }
    const { result, file } = await makeFile(what, job, showExportStart);
    showExportResult(result, file);
    exp.job = null;
    exportStage('done');
    $('ex-show').focus();
  } catch (e) {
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
$('ex-show').addEventListener('click', () => ob.showExport());
$('ex-play').addEventListener('click', () => ob.playExport());
ob.onExportStop(stopExport);
