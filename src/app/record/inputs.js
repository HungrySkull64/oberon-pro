'use strict';
// What is recorded from: the microphone, camera and screen picked in the recording bar.
// Each is opened as it is picked and closed when another one is, or with the bar.

const REC_KEY = 'voice'; // { mic, hear, camera } as last chosen, on this computer
const NO_MIC = 'none';
const recChoices = () => ({
  ...{ mic: '', hear: false, camera: '' },
  ...JSON.parse(localStorage.getItem(REC_KEY) || '{}'),
});

const newInput = () => ({ open: null, opening: false, trouble: '', turn: 0 }); // turn: a late one isn't wanted any more
const inputs = { mic: newInput(), camera: newInput(), screen: newInput() };
const allInputs = () => Object.values(inputs);

// The screens aren't kept: which one is which changes, and it should never be a surprise.
const keepRecChoices = () =>
  localStorage.setItem(
    REC_KEY,
    JSON.stringify({ mic: $('rec-mic').value, hear: $('rec-hear').checked, camera: $('rec-camera').value }),
  );

const openInput = {
  mic: (id) => openMic(id, hearMic, () => lostInput('microphone')),
  camera: (id) => openFilmSource('camera', id, () => lostInput('camera')),
  screen: (id) => openFilmSource('screen', id, () => lostInput('screen')),
};
const inputTrouble = (kind, e) => (kind === 'mic' ? micTrouble(e) : filmTrouble(kind, e));
const wantsInput = (kind, id) => (kind === 'mic' ? id !== NO_MIC : !!id);

// Closes what was open of this kind and opens another.
async function switchInput(kind, id) {
  const input = inputs[kind];
  closeInput(input);
  const { turn } = input;
  input.opening = wantsInput(kind, id);
  showInputs();
  if (!input.opening) return;
  try {
    const opened = await openInput[kind](id);
    if (turn !== input.turn) {
      opened.close();
      return;
    }
    input.open = opened;
    if (kind !== 'screen') await listInputs();
  } catch (e) {
    if (turn === input.turn) input.trouble = inputTrouble(kind, e);
  }
  if (turn !== input.turn) return;
  input.opening = false;
  showInputs();
}

function closeInput(input) {
  input.open?.close();
  Object.assign(input, { open: null, opening: false, trouble: '', turn: input.turn + 1 });
}

const closeInputs = () => allInputs().forEach(closeInput);

// Unplugged: a take ends there and is kept.
function lostInput(what) {
  if (isRecording()) {
    endTake(`The ${what} was cut off. `);
    return;
  }
  const kind = what === 'microphone' ? 'mic' : what;
  closeInput(inputs[kind]);
  inputs[kind].trouble = `The ${what} was cut off. Pick one again`;
  showInputs();
}

// ---------- The lists ----------

// Shows what there is. One that isn't plugged in now shows as off.
function fillInput(id, off, names, value) {
  fillSelect(id, { ...off, ...names }, value);
  if ($(id).selectedIndex < 0) $(id).selectedIndex = 0;
}

async function listInputs() {
  const [mics, cameras] = [await micNames(), await cameraNames()];
  const { mic, camera } = recorder.stage && $('rec-mic').options.length ? pickedInputs() : recChoices();
  const micId = mic === NO_MIC ? mic : (inputs.mic.open?.id ?? mic);
  // The list has names, so "No microphone" goes last: the usual one is on top.
  fillSelect('rec-mic', { ...mics, [NO_MIC]: 'No microphone' }, micId);
  if ($('rec-mic').selectedIndex < 0) $('rec-mic').selectedIndex = 0;
  fillInput('rec-camera', { '': 'Camera off' }, cameras, camera);
}

const pickedInputs = () => ({ mic: $('rec-mic').value, camera: $('rec-camera').value });

async function listScreens() {
  fillInput('rec-screen', { '': 'Screen off' }, {}, '');
  fillInput('rec-screen', { '': 'Screen off' }, await screenNames().catch(() => ({})), '');
}

// ---------- What it says ----------

// The recording may start once everything picked is open, or could not be.
function showInputs() {
  if (recorder.stage !== 'ready') return;
  const opening = allInputs().some((x) => x.opening);
  const open = allInputs().some((x) => x.open);
  const could = $('rec-start').disabled;
  $('rec-start').disabled = opening || !open;
  if (could && !$('rec-start').disabled && document.activeElement === $('rec-cancel')) $('rec-start').focus();
  showSelfView();
  recSays(inputsSay(opening, open));
}

function inputsSay(opening, open) {
  const trouble = allInputs().find((x) => x.trouble);
  if (opening) return inputs.mic.opening ? 'Opening the microphone…' : 'Opening…';
  if (trouble) return trouble.trouble;
  if (inputs.mic.open) return 'Say something: the bar should move';
  return open ? 'Ready, without sound' : 'Pick what to record';
}
