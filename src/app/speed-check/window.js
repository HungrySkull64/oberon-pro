'use strict';
// The Speed check window: start it, see how this computer does, use the settings that
// suit it, and copy the results.
const checkShown = { results: null, changes: [] };

const CHECK_TITLES = { setup: 'Speed check', busy: 'Checking', done: 'Your computer', failed: 'Speed check' };
function checkStage(name) {
  $('speed-check').dataset.stage = name;
  $('sc-title').textContent = CHECK_TITLES[name];
}

const settingsNow = () => ({
  ...{ lines: quality.playing(), level: quality.level, lighter: quality.lighter },
  ...{ copies: lightCopies.on, encoder: exp.set.encoder },
});

function openSpeedCheck() {
  activeMode().pause();
  checkStage('setup');
  $('speed-check').hidden = false;
  blockBehind($('speed-check'), true);
  $('sc-go').focus();
}

function closeSpeedCheck() {
  $('speed-check').hidden = true;
  blockBehind($('speed-check'), false);
}

function showCheckProgress(p, what) {
  $('sc-fill').style.width = `${p * 100}%`;
  $('sc-now').textContent = what;
}

const checkRow = (name, value) => {
  const row = make('div', 'ex-row');
  row.append(make('span', '', name), make('div', '', value));
  return row;
};

function showCheckResults() {
  const { results, changes } = checkShown;
  $('sc-results').replaceChildren(...shortResults(results).map(([name, value]) => checkRow(name, value)));
  $('sc-changes').replaceChildren(...changes.map(({ name, from, to }) => checkRow(name, `${from} → ${to}`)));
  $('sc-advice').textContent = changes.length
    ? 'Better for this computer'
    : 'Your settings already suit this computer.';
  $('sc-advice').classList.toggle('ps-group', changes.length > 0);
  $('sc-use').hidden = !changes.length;
  $('sc-copy').textContent = 'Copy results';
  checkStage('done');
  $(changes.length ? 'sc-use' : 'sc-copy').focus();
}

async function startSpeedCheck() {
  if (speedCheck.job) return;
  if (isExportingBehind()) {
    $('sc-error').textContent =
      'A video is still exporting, which would slow the check down. Try again when it is done.';
    checkStage('failed');
    return;
  }
  checkStage('busy');
  $('sc-stop').focus();
  const job = { stopped: false, progress: showCheckProgress };
  try {
    checkShown.results = await checkSpeed(job);
    checkShown.changes = settingChanges(bestSettings(checkShown.results), settingsNow());
    showCheckResults();
  } catch (e) {
    if (job.stopped) {
      closeSpeedCheck();
      return;
    }
    $('sc-error').textContent = errorText(e);
    checkStage('failed');
  }
}

function stopSpeedCheck() {
  if (!speedCheck.job) return;
  speedCheck.job.stopped = true;
  $('sc-now').textContent = 'Stopping…';
  ob.speedCheck.end(); // the test videos may still be on their way
}

function useBestSettings() {
  const { level, lighter, copies, encoder } = Object.assign({}, ...checkShown.changes.map((c) => c.set));
  if (level) changeQuality({ level, lighter });
  if (copies) useLightCopies(true);
  if (encoder) {
    exp.set.encoder = encoder;
    keepExportSettings();
  }
  closeSpeedCheck();
  setStatusHint('Your settings now suit this computer');
}

const speedCheckItem = () => ({
  label: 'Speed check…',
  title: 'Times playback, dragging and export on this computer, and finds the settings that suit it',
  action: openSpeedCheck,
});

$('sc-go').addEventListener('click', startSpeedCheck);
$('sc-stop').addEventListener('click', stopSpeedCheck);
$('sc-use').addEventListener('click', useBestSettings);
$('sc-copy').addEventListener('click', async () => {
  await ob.speedCheck.copy(fullResults(checkShown.results, ob.appVersion, settingsNow()));
  $('sc-copy').textContent = 'Copied';
});
for (const b of document.querySelectorAll('#speed-check .ex-close')) b.addEventListener('click', closeSpeedCheck);

window.addEventListener(
  'keydown',
  (e) => {
    if ($('speed-check').hidden) return;
    e.stopImmediatePropagation();
    if (e.key !== 'Escape') return;
    if (speedCheck.job) stopSpeedCheck();
    else closeSpeedCheck();
  },
  true,
);
