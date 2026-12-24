'use strict';
// The recording bar over the timeline: pick a microphone, a camera or a screen, see that
// it hears and sees you, record while the edit plays, and stop. inputs.js opens what is
// picked and run.js does the recording.

const recBar = { level: newLevel(), word: newWord() };

const setRecStage = (stage) => {
  recorder.stage = stage;
  $('recorder').hidden = !stage;
  if (stage) $('recorder').dataset.stage = stage;
};

async function openRecorder() {
  if (recorder.stage || !$('export').hidden) return;
  setMode('timeline');
  activeMode().pause();
  viewZoom.fit();
  recorder.from = snapFrame(tl.playhead);
  setRecStage('ready');
  blockBehind($('recorder'), true);
  placeRecBar();
  const { mic, hear, camera } = recChoices();
  $('rec-hear').checked = hear;
  $('rec-start').disabled = true;
  recSays('Opening the microphone…');
  $('rec-cancel').focus();
  requestAnimationFrame(recLoop);
  listScreens();
  rescueFilms();
  await listInputs();
  if (recorder.stage !== 'ready') return;
  switchInput('camera', $('rec-camera').value && camera);
  await switchInput('mic', mic);
}

// Recordings a crash cut short go to Media.
async function rescueFilms() {
  const files = await wc.film.rescue().catch(() => []);
  if (!files.length) return;
  addMedia(files, recordingsFolder());
  const names = media.filter((m) => files.includes(m.path)).map((m) => m.name);
  setStatusHint(`A recording that was cut short is back, in Media: ${names.join(', ')}`);
}

function closeRecorder() {
  closeInputs();
  takeGhost.remove();
  if (prog.gain) prog.gain.gain.value = 1;
  setRecStage(null);
  showSelfView();
  blockBehind($('recorder'), false);
}

const recSays = (text) => {
  if ($('rec-says').textContent !== text) $('rec-says').textContent = text;
  $('rec-says').title = text;
};

// Just above the tracks, over the buttons that can't be used meanwhile.
function placeRecBar() {
  const r = $('timeline').getBoundingClientRect();
  const card = $('rec-card');
  card.style.left = `${r.left + r.width / 2}px`;
  card.style.bottom = `${innerHeight - $('tl-bar').getBoundingClientRect().bottom}px`;
}

// ---------- What shows meanwhile ----------

function hearMic(piece) {
  const loud = piece.s.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  const seconds = piece.s.length / AUDIO_RATE;
  moveLevel(recBar.level, levelDb(loud), seconds);
  moveWord(recBar.word, levelDb(loud), seconds, true);
  keepSound(piece);
}

function recLoop() {
  if (!recorder.stage) return;
  requestAnimationFrame(recLoop);
  const { word } = recBar.word;
  $('rec-level').style.width = inputs.mic.open ? `${100 * meterHeight(recBar.level.bar)}%` : 0;
  $('recorder').dataset.word = word;
  const calm = !allInputs().some((x) => x.opening || x.trouble);
  if (recorder.stage === 'ready' && inputs.mic.open && word && calm) recSays(micWords[word]);
  if (recorder.stage !== 'on') return;
  const t = recorder.from + takeSeconds();
  recSays(clockText(t - recorder.from, 1));
  takeGhost.style.width = `${xOf(t - recorder.from)}px`;
  if (prog.playing) return;
  // Past the end of the edit the recording goes on.
  tl.playhead = t;
  renderPlayhead();
  followPlayhead();
}

const micWords = {
  Quiet: 'A bit quiet: move a little closer',
  Good: 'It hears you well',
  'Too loud': 'Too loud: move back a little',
};

const takeGhost = make('div', '');
takeGhost.id = 'take-ghost';

function showTakeGhost() {
  const { from } = recorder;
  const track = inputs.mic.open ? (voiceTrack(from) ?? baseTrack('audio')) : (filmTrack(from) ?? baseTrack('video'));
  takeGhost.style.left = `${xOf(from)}px`;
  takeGhost.style.width = '0';
  lanesEl.querySelector(`[data-track="${track}"]`).append(takeGhost);
}

// ---------- Controls ----------

$('t-record').addEventListener('click', openRecorder);
$('rec-start').addEventListener('click', startTake);
$('rec-stop').addEventListener('click', () => endTake());
$('rec-drop').addEventListener('click', dropTake);
$('rec-cancel').addEventListener('click', closeRecorder);
$('rec-hear').addEventListener('change', keepRecChoices);
for (const kind of ['mic', 'camera', 'screen']) {
  $(`rec-${kind}`).addEventListener('change', (e) => {
    keepRecChoices();
    switchInput(kind, e.target.value);
  });
}
window.addEventListener('resize', placeRecBar);

window.addEventListener(
  'keydown',
  (e) => {
    if (!recorder.stage) return;
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (recorder.stage === 'ready') {
      if (e.key === 'Escape') closeRecorder();
      return;
    }
    // Any of these stops, and what was recorded is kept.
    if (!['Escape', 'Enter', ' '].includes(e.key) || e.target === $('rec-drop')) return;
    e.preventDefault();
    endTake();
  },
  true,
);
