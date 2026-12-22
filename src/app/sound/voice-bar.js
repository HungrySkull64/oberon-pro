'use strict';
// The voice bar over the timeline: pick a microphone, see that it hears you,
// record while the edit plays, and stop. The take lands where the playhead was.
// What is kept and where it goes is worked out in voice.js.

const VOICE_KEY = 'voice'; // { mic, hear } as last chosen, on this computer
const voiceBar = {
  mic: null, // open microphone
  take: null, // voiceTake, while recording
  file: null, // where it is written
  began: 0, // AudioContext time the take began
  level: newLevel(),
  word: newWord(),
  opening: 0, // counts openings, so a late microphone knows it isn't wanted any more
};
const voiceChoices = () => ({ mic: '', hear: false, ...JSON.parse(localStorage.getItem(VOICE_KEY) || '{}') });

const setVoiceStage = (stage) => {
  voice.stage = stage;
  $('voice').hidden = !stage;
  if (stage) $('voice').dataset.stage = stage;
};

async function openVoice() {
  if (voice.stage || !$('export').hidden) return;
  setMode('timeline');
  activeMode().pause();
  voice.from = snapFrame(tl.playhead);
  setVoiceStage('ready');
  blockBehind($('voice'), true);
  placeVoiceBar();
  $('vo-hear').checked = voiceChoices().hear;
  $('vo-start').disabled = true;
  voiceSays('Opening the microphone…');
  $('vo-cancel').focus();
  requestAnimationFrame(voiceLoop);
  await startMic(voiceChoices().mic);
}

async function startMic(id) {
  const opening = ++voiceBar.opening;
  voiceBar.mic?.close();
  voiceBar.mic = null;
  try {
    const mic = await openMic(id, hearVoice, () => endVoice('The microphone was unplugged. '));
    if (opening !== voiceBar.opening || !voice.stage) {
      mic.close();
      return;
    }
    voiceBar.mic = mic;
    const names = await micNames();
    fillSelect('vo-mic', names, mic.id);
    voiceSays('Say something: the bar should move');
    $('vo-start').disabled = false;
    $('vo-start').focus();
  } catch (e) {
    if (opening === voiceBar.opening) voiceSays(micTrouble(e));
  }
}

function closeVoice() {
  voiceBar.opening++;
  voiceBar.mic?.close();
  Object.assign(voiceBar, { mic: null, take: null, file: null });
  voiceGhost.remove();
  if (prog.gain) prog.gain.gain.value = 1;
  setVoiceStage(null);
  blockBehind($('voice'), false);
}

const voiceSays = (text) => ($('vo-says').textContent = text);

// Just above the tracks, over the buttons that can't be used meanwhile.
function placeVoiceBar() {
  const r = $('timeline').getBoundingClientRect();
  const card = $('vo-card');
  card.style.left = `${r.left + r.width / 2}px`;
  card.style.bottom = `${innerHeight - $('tl-bar').getBoundingClientRect().bottom}px`;
}

// ---------- Recording ----------

function hearVoice(piece) {
  const loud = piece.s.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  const seconds = piece.s.length / AUDIO_RATE;
  moveLevel(voiceBar.level, levelDb(loud), seconds);
  moveWord(voiceBar.word, levelDb(loud), seconds, true);
  try {
    voiceBar.take?.add(piece);
  } catch (e) {
    endVoice(`Recording stopped: ${errorText(e)}. `);
  }
}

async function startVoice() {
  if (voice.stage !== 'ready' || !voiceBar.mic) return;
  setVoiceStage('count');
  $('vo-stop').focus();
  const { opening } = voiceBar;
  const stopped = () => opening !== voiceBar.opening;
  for (let n = 3; n > 0; n--) {
    voiceSays(`Recording in ${n}`);
    await pause(700);
    if (stopped()) return;
  }
  let file;
  try {
    file = await wc.newVoiceFile(AUDIO_RATE);
  } catch (e) {
    if (stopped()) return;
    setVoiceStage('ready');
    voiceSays(`Could not make a file for it: ${errorText(e)}`);
    return;
  }
  if (stopped()) {
    file.discard();
    return;
  }
  voiceBar.file = file;
  voiceBar.take = voiceTake((s) => file.write(s));
  await playForVoice();
  if (stopped()) return;
  setVoiceStage('on');
  voiceSays('');
  showVoiceGhost();
  voiceBar.take.begin(voiceBar.began);
}

// Plays the edit under the voice, if there is any left to play, and notes when it is
// heard: that is the moment the take has to line up with.
async function playForVoice() {
  if (voice.from < tlDuration() - frameDur()) {
    await progPlayFrom(voice.from);
    if (prog.playing) {
      prog.gain.gain.value = $('vo-hear').checked ? 1 : 0;
      voiceBar.began = prog.clockStart + (audioCtx.currentTime - heardTime());
      return;
    }
  }
  voiceBar.began = audioCtx.currentTime;
}

// Stops, and keeps the take if there is anything in it. `why`: what to say first, if it wasn't the user.
async function endVoice(why = '') {
  const { take, file } = voiceBar;
  const { stage } = voice;
  if (!stage) return;
  progPause();
  closeVoice();
  programSeek(voice.from);
  if (stage !== 'on' || !(take.seconds() > 0.2)) {
    file?.discard();
    if (why) setStatusHint(why);
    return;
  }
  file.close();
  const m = await voiceMedia(file.path);
  const c = m.info && placeVoice(m, voice.from);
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

function dropVoice() {
  const { file } = voiceBar;
  progPause();
  closeVoice();
  programSeek(voice.from);
  file?.discard();
}

// ---------- What shows meanwhile ----------

function voiceLoop() {
  if (!voice.stage) return;
  requestAnimationFrame(voiceLoop);
  $('vo-level').style.width = `${100 * meterHeight(voiceBar.level.bar)}%`;
  $('voice').dataset.word = voiceBar.word.word;
  if (voice.stage === 'ready' && voiceBar.mic && voiceBar.word.word) voiceSays(voiceWords[voiceBar.word.word]);
  if (voice.stage !== 'on') return;
  const t = voice.from + Math.max(0, audioCtx.currentTime - voiceBar.began);
  voiceSays(clockText(t - voice.from, 1));
  voiceGhost.style.width = `${xOf(t - voice.from)}px`;
  if (prog.playing) return;
  // Past the end of the edit the voice goes on.
  tl.playhead = t;
  renderPlayhead();
  followPlayhead();
}

const voiceWords = {
  Quiet: 'A bit quiet: move a little closer',
  Good: 'It hears you well',
  'Too loud': 'Too loud: move back a little',
};

const voiceGhost = make('div', '');
voiceGhost.id = 'voice-ghost';

function showVoiceGhost() {
  const lane = lanesEl.querySelector(`[data-track="${voiceTrack(voice.from) ?? baseTrack('audio')}"]`);
  voiceGhost.style.left = `${xOf(voice.from)}px`;
  voiceGhost.style.width = '0';
  lane.append(voiceGhost);
}

// ---------- Controls ----------

const keepVoiceChoices = () =>
  localStorage.setItem(VOICE_KEY, JSON.stringify({ mic: $('vo-mic').value, hear: $('vo-hear').checked }));
$('t-voice').addEventListener('click', openVoice);
$('vo-start').addEventListener('click', startVoice);
$('vo-stop').addEventListener('click', () => endVoice());
$('vo-drop').addEventListener('click', dropVoice);
$('vo-cancel').addEventListener('click', closeVoice);
$('vo-hear').addEventListener('change', keepVoiceChoices);
$('vo-mic').addEventListener('change', () => {
  keepVoiceChoices();
  startMic($('vo-mic').value);
});
window.addEventListener('resize', placeVoiceBar);

window.addEventListener(
  'keydown',
  (e) => {
    if (!voice.stage) return;
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (voice.stage === 'ready') {
      if (e.key === 'Escape') closeVoice();
      return;
    }
    // Any of these stops, and what was said is kept.
    if (!['Escape', 'Enter', ' '].includes(e.key) || e.target === $('vo-drop')) return;
    e.preventDefault();
    endVoice();
  },
  true,
);
