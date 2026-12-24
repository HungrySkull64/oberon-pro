'use strict';
// The Collect window: copies the project and all its media into one new folder,
// to move to another computer or keep safe. The copying is in
// src/main/collect-files.js. The project that is open stays as it is.
const isCollecting = () => $('collect').dataset.stage === 'busy';
const manyFiles = (n) => `${n} file${n === 1 ? '' : 's'}`;

function collectStage(stage) {
  $('collect').dataset.stage = stage;
  $('co-title').textContent = {
    setup: 'Collect into one folder',
    busy: 'Collecting',
    done: 'Your project is in one folder',
    failed: "Couldn't collect the project",
  }[stage];
}

async function openCollect() {
  if (!$('collect').hidden || !$('export').hidden) return;
  activeMode().pause();
  const plan = await ob.collect.plan(packWork().media);
  $('co-what').textContent =
    `Copies "${work.name}" and its media (${manyFiles(plan.files)}, ${fileSize(plan.bytes)}) into a new folder. The copies don't say where they were filmed. Your own files stay as they are.`;
  showLeftOut($('co-missing'), plan.missing);
  collectStage('setup');
  $('collect').hidden = false;
  blockBehind($('collect'), true);
  $('co-go').focus();
}

function showLeftOut(el, missing) {
  el.hidden = !missing;
  el.textContent = `${manyFiles(missing)} missing, so not copied. Find ${missing === 1 ? 'it' : 'them'} in Media first to include ${missing === 1 ? 'it' : 'them'}.`;
}

function showUnsure(el, names) {
  el.hidden = !names.length;
  el.textContent = `May still say where ${names.length === 1 ? 'it was' : 'they were'} filmed: ${names.join(', ')}`;
}

function closeCollect() {
  if (isCollecting()) return;
  $('collect').hidden = true;
  blockBehind($('collect'), false);
}

async function startCollect() {
  if (isCollecting()) return;
  const dir = await ob.collect.askWhere();
  if (!dir || isCollecting()) return;
  collectStage('busy');
  showCollected(0, 'Starting…');
  $('co-stop').disabled = false;
  $('co-stop').focus();
  try {
    const made = await ob.collect.start(dir, work.name, packWork());
    if (!made) {
      collectStage('setup');
      return;
    }
    $('co-result').textContent = `${made.folder} · ${fileSize(made.bytes)}`;
    showLeftOut($('co-left-out'), made.missing.length);
    showUnsure($('co-unsure'), made.unsure);
    collectStage('done');
    $('co-show').focus();
  } catch (e) {
    $('co-error').textContent = errorText(e);
    collectStage('failed');
  }
}

function showCollected(p, what) {
  $('co-fill').style.width = `${p * 100}%`;
  $('co-now').textContent = what;
  $('co-percent').textContent = `${Math.floor(p * 100)}%`;
}

function stopCollect() {
  $('co-stop').disabled = true;
  ob.collect.stop();
}

$('co-go').addEventListener('click', startCollect);
$('co-stop').addEventListener('click', stopCollect);
$('co-show').addEventListener('click', () => ob.collect.show());
$('co-back').addEventListener('click', () => collectStage('setup'));
for (const b of document.querySelectorAll('#collect .ex-close')) b.addEventListener('click', closeCollect);
ob.collect.onProgress(showCollected);

window.addEventListener(
  'keydown',
  (e) => {
    if ($('collect').hidden) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') closeCollect();
  },
  true,
);
