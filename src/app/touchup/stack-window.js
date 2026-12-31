'use strict';
// Several clips in the Touch up window: a podcast stacked on the tracks. Listens to all
// of them, shows what it takes each layer for, and does the touch-up. The rest of
// the window is window.js.

function openStack() {
  const layers = selectedLayers();
  const trouble = stackTrouble(layers);
  if (trouble) {
    setStatusHint(trouble);
    return;
  }
  activeMode().pause();
  const clips = layers.flatMap((l) => [l.picture, l.sound].filter(Boolean));
  const stack = { layers, base: Math.min(...clips.map((c) => c.start)), off: false };
  startTouchup({ ...{ m: null, clip: null, stack, hears: true, scanning: true }, range: [0, 0], hear: hearStack });
  touch.look = { frame: layers.some((l) => l.frame), voice: undefined };
  placeStack();
  showTouchup();
  showLayers();
  scanStack(stack);
}

const stillOn = (stack) => touch.stack === stack && !$('touchup').hidden;

async function scanStack(stack) {
  showListening(0, 'Comparing the layers…');
  await pause(30); // so that the window shows first
  await findSteps(stack).catch((e) => setStatus(`Lining up: ${e.message}`));
  if (!stillOn(stack)) return;
  touch.look.lineUp = stack.off && roomToLineUp(stack);
  if (stack.off && !touch.look.lineUp) touch.trouble = 'They are out of step, but there is no room to line them up.';
  touch.scanning = false;
  stackChanged();
  setUpVoices(stack);
  await listenToStack(stack);
}

// Works everything out again, after something new is known.
function stackChanged() {
  placeStack();
  const { stack, look } = touch;
  look.silent = stack.podcast;
  look.switch = stack.shots.length > 1;
  showLayers();
  showTouchRows();
  planTouchup();
}

async function listenToStack(stack) {
  const heard = stack.layers.filter((l) => l.sound);
  const whole = heard.reduce((sum, l) => sum + mediaLength(l.sound.m), 0);
  let done = 0;
  for (const l of heard) {
    const { m } = l.sound;
    const show = (share) => stillOn(stack) && showListening((done + share * mediaLength(m)) / whole);
    show(0);
    l.heard = await wordsOf(m, show).catch((e) => {
      if (stillOn(stack)) wordsFailed(e);
      return null;
    });
    if (!stillOn(stack)) return;
    done += mediaLength(m);
  }
  touch.words = [];
  $('tu-listening').hidden = true;
  stackChanged();
}

// Each voice is cleaned by what its own microphone heard.
async function setUpVoices(stack) {
  for (const l of stack.layers.filter((x) => x.sound)) {
    l.voice = await tunedEffect('rescue', { ...l.sound, effects: [] }).catch(() => null);
    if (!stillOn(stack)) return;
  }
  touch.look.voice = stack.layers.some((l) => l.voice) || null;
  showTouchRows();
  showTouchSums();
}

const planStack = (how) => planTogether(touch.stack.layers, touch.stack.heard, WAVE_PER_SECOND, how);

function doStack(cuts) {
  const { stack, how, look } = touch;
  const on = Object.fromEntries(['frame', 'voice', 'switch', 'lineUp'].map((k) => [k, how[k] && !!look[k]]));
  const silent = look.silent ? how.silent : 'keep';
  return touchUpStack(stack, cuts, { ...on, air: silent === 'out', quiet: silent !== 'keep', fade: how.fade });
}

// All layers at once, as they will lie.
async function hearStack(from, to) {
  const { layers } = touch.stack;
  const parts = layers
    .filter((l) => l.sound && l.role !== 'copy' && l.from < to && l.to > from)
    .map(async (l) => {
      const at = Math.max(from, l.from);
      const s = await readClipSound({ ...l.sound, start: l.from }, at, to - at);
      return { s, skip: Math.round((at - from) * AUDIO_RATE) * 2 };
    });
  const out = new Float32Array(Math.round((to - from) * AUDIO_RATE) * 2);
  for (const { s, skip } of await Promise.all(parts))
    if (s) for (let i = 0; i < s.length && skip + i < out.length; i++) out[skip + i] += s[i];
  return out;
}

// ---------- The list of layers ----------

const layerText = {
  talk: (l, stack) =>
    stack.podcast ? `Talks ${Math.round(shareOfTalk(l, stack.layers) * 100)}% of the time` : 'Talking',
  copy: () => 'Hears the same as the others',
  music: () => 'Music: plays on, not cut',
  sound: () => 'Sound',
  idle: () => 'No talking',
};

function stepText(l, { off, moved }) {
  if (!off || !l.sound || l.role === 'music') return '';
  if (!l.sure) return ', left where you put it';
  const by = Math.abs(l.by - moved);
  return by > IN_STEP ? `, ${by.toFixed(2)} s out of step` : '';
}

function showLayers() {
  const { stack } = touch;
  $('tu-title').textContent = stack.podcast
    ? 'Touch up this podcast'
    : `Touch up ${stack.layers.length} clips together`;
  const rows = stack.layers.map((l) => {
    const row = make('div', `tu-layer ${l.role}`);
    const track = make('b', '', trackLabel(trackById(l.track)));
    const name = make('span', 'tu-text', clipName(l.clip));
    name.title = name.textContent;
    const what = make('span', 'tu-what', layerText[l.role](l, stack) + stepText(l, stack));
    const lane = make('div', 'tu-lane');
    for (const [from, to] of l.turns || []) {
      const turn = make('i');
      turn.style.left = `${(from / stack.seconds) * 100}%`;
      turn.style.width = `${((to - from) / stack.seconds) * 100}%`;
      lane.append(turn);
    }
    row.append(track, name, what, lane);
    return row;
  });
  $('tu-layers').replaceChildren(...rows);
}
