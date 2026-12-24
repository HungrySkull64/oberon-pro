'use strict';
// The recording bar over the timeline: pick a microphone, see that it hears you,
// record while the edit plays, and stop. The take lands where the playhead was.
// What is kept and where it goes is worked out in take.js.

const REC_KEY = 'voice'; // { mic, hear } as last chosen, on this computer
const recBar = {
  mic: null, // open microphone
  take: null, // soundTake, while recording
  file: null, // where it is written
  began: 0, // AudioContext time the take began
  level: newLevel(),
  word: newWord(),
  opening: 0, // counts openings, so a late microphone knows it isn't wanted any more
};
const recChoices = () => ({ mic: '', hear: false, ...JSON.parse(localStorage.getItem(REC_KEY) || '{}') });

const setRecStage = (stage) => {
  recorder.stage = stage;
  $('recorder').hidden = !stage;
  if (stage) $('recorder').dataset.stage = stage;
};

async function openRecorder() {
  if (recorder.stage || !$('export').hidden) return;
  setMode('timeline');
  activeMode().pause();
  recorder.from = snapFrame(tl.playhead);
  setRecStage('ready');
  blockBehind($('recorder'), true);
  placeRecBar();
  $('rec-hear').checked = recChoices().hear;
  $('rec-start').disabled = true;
  recSays('Opening the microphone…');
  $('rec-cancel').focus();
  requestAnimationFrame(recLoop);
  await startMic(recChoices().mic);
}

async function startMic(id) {
  const opening = ++recBar.opening;
  recBar.mic?.close();
  recBar.mic = null;
  try {
    const mic = await openMic(id, hearMic, () => endTake('The microphone was unplugged. '));
    if (opening !== recBar.opening || !recorder.stage) {
      mic.close();
      return;
    }
    recBar.mic = mic;
    const names = await micNames();
    fillSelect('rec-mic', names, mic.id);
    recSays('Say something: the bar should move');
    $('rec-start').disabled = false;
    $('rec-start').focus();
  } catch (e) {
    if (opening === recBar.opening) recSays(micTrouble(e));
  }
}

function closeRecorder() {
  recBar.opening++;
  recBar.mic?.close();
  Object.assign(recBar, { mic: null, take: null, file: null });
  takeGhost.remove();
  if (prog.gain) prog.gain.gain.value = 1;
  setRecStage(null);
  blockBehind($('recorder'), false);
}

const recSays = (text) => ($('rec-says').textContent = text);

// Just above the tracks, over the buttons that can't be used meanwhile.
function placeRecBar() {
  const r = $('timeline').getBoundingClientRect();
  const card = $('rec-card');
  card.style.left = `${r.left + r.width / 2}px`;
  card.style.bottom = `${innerHeight - $('tl-bar').getBoundingClientRect().bottom}px`;
}

// ---------- Recording ----------

function hearMic(piece) {
  const loud = piece.s.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  const seconds = piece.s.length / AUDIO_RATE;
  moveLevel(recBar.level, levelDb(loud), seconds);
  moveWord(recBar.word, levelDb(loud), seconds, true);
  try {
    recBar.take?.add(piece);
  } catch (e) {
    endTake(`Recording stopped: ${errorText(e)}. `);
  }
}

async function startTake() {
  if (recorder.stage !== 'ready' || !recBar.mic) return;
  setRecStage('count');
  $('rec-stop').focus();
  const { opening } = recBar;
  const stopped = () => opening !== recBar.opening;
  for (let n = 3; n > 0; n--) {
    recSays(`Recording in ${n}`);
    await pause(700);
    if (stopped()) return;
  }
  let file;
  try {
    file = await wc.newVoiceFile(AUDIO_RATE);
  } catch (e) {
    if (stopped()) return;
    setRecStage('ready');
    recSays(`Could not make a file for it: ${errorText(e)}`);
    return;
  }
  if (stopped()) {
    file.discard();
    return;
  }
  recBar.file = file;
  recBar.take = soundTake((s) => file.write(s));
  await playForTake();
  if (stopped()) return;
  setRecStage('on');
  recSays('');
  showTakeGhost();
  recBar.take.begin(recBar.began);
}

// Plays the edit under the voice, if there is any left to play, and notes when it is
// heard: that is the moment the take has to line up with.
async function playForTake() {
  if (recorder.from < tlDuration() - frameDur()) {
    await progPlayFrom(recorder.from);
    if (prog.playing) {
      prog.gain.gain.value = $('rec-hear').checked ? 1 : 0;
      recBar.began = prog.clockStart + (audioCtx.currentTime - heardTime());
      return;
    }
  }
  recBar.began = audioCtx.currentTime;
}

// Stops, and keeps the take if there is anything in it. `why`: what to say first, if it wasn't the user.
async function endTake(why = '') {
  const { take, file } = recBar;
  const { stage } = recorder;
  if (!stage) return;
  progPause();
  closeRecorder();
  programSeek(recorder.from);
  if (stage !== 'on' || !(take.seconds() > 0.2)) {
    file?.discard();
    if (why) setStatusHint(why);
    return;
  }
  file.close();
  const m = await voiceMedia(file.path);
  const c = m.info && placeVoice(m, recorder.from);
  setStatusHint(
    c ? `${why}${m.name} is on ${trackLabel(trackById(c.track))}. Press Space to hear it` : `${why}It is in Media`,
  );
}

// The recording as media, in a folder of its own, once it can be used.
async function voiceMedia(path) {
  addMedia([path], binFolderNamed(binFolders, 'Voice').id);
  const m = media.find((x) => x.path === path);
  while (!m.info && !m.error) await pause(10);
  return m;
}

function dropTake() {
  const { file } = recBar;
  progPause();
  closeRecorder();
  programSeek(recorder.from);
  file?.discard();
}

// ---------- What shows meanwhile ----------

function recLoop() {
  if (!recorder.stage) return;
  requestAnimationFrame(recLoop);
  $('rec-level').style.width = `${100 * meterHeight(recBar.level.bar)}%`;
  $('recorder').dataset.word = recBar.word.word;
  if (recorder.stage === 'ready' && recBar.mic && recBar.word.word) recSays(micWords[recBar.word.word]);
  if (recorder.stage !== 'on') return;
  const t = recorder.from + Math.max(0, audioCtx.currentTime - recBar.began);
  recSays(clockText(t - recorder.from, 1));
  takeGhost.style.width = `${xOf(t - recorder.from)}px`;
  if (prog.playing) return;
  // Past the end of the edit the voice goes on.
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
  const lane = lanesEl.querySelector(`[data-track="${voiceTrack(recorder.from) ?? baseTrack('audio')}"]`);
  takeGhost.style.left = `${xOf(recorder.from)}px`;
  takeGhost.style.width = '0';
  lane.append(takeGhost);
}

// ---------- Controls ----------

const keepRecChoices = () =>
  localStorage.setItem(REC_KEY, JSON.stringify({ mic: $('rec-mic').value, hear: $('rec-hear').checked }));
$('t-record').addEventListener('click', openRecorder);
$('rec-start').addEventListener('click', startTake);
$('rec-stop').addEventListener('click', () => endTake());
$('rec-drop').addEventListener('click', dropTake);
$('rec-cancel').addEventListener('click', closeRecorder);
$('rec-hear').addEventListener('change', keepRecChoices);
$('rec-mic').addEventListener('change', () => {
  keepRecChoices();
  startMic($('rec-mic').value);
});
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
    // Any of these stops, and what was said is kept.
    if (!['Escape', 'Enter', ' '].includes(e.key) || e.target === $('rec-drop')) return;
    e.preventDefault();
    endTake();
  },
  true,
);
