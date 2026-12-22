'use strict';
// Working together with the Driftwave player: play a clip there, or bring in what
// is playing there, at the same moment. Off until turned on in the project menu;
// the button in the top bar is only there while it is on.
const DRIFTWAVE_KEY = 'wavecut.driftwave';
let driftwave = { on: false, connected: false, playing: null };

function showDriftwave(status) {
  driftwave = status;
  $('driftwave-btn').hidden = !status.on;
  $('driftwave-btn').classList.toggle('connected', status.connected);
  $('driftwave-btn').title = driftwaveHeading(status);
}

async function turnDriftwave(on) {
  localStorage.setItem(DRIFTWAVE_KEY, on ? 'on' : 'off');
  showDriftwave(await wc.driftwave.turn(on));
}

const driftwaveSwitch = () => ({
  label: 'Connect to Driftwave',
  title: 'Play clips in the Driftwave player, and bring in what it is playing. Only on this computer.',
  checked: driftwave.on,
  action: () => turnDriftwave(!driftwave.on),
});

// ---------- Handing over ----------

// Plays media in Driftwave from `t` seconds in. Only one app plays at a time.
async function playInDriftwave(m, t) {
  activeMode().pause();
  try {
    await wc.driftwave.play(m.path, t);
    setStatusHint(`Playing ${m.name} in Driftwave`);
  } catch (e) {
    setStatusHint(`Driftwave couldn't play it: ${errorText(e)}`);
  }
}

// The menu item for that, or none while Driftwave isn't there.
const driftwaveItems = (m, t = 0) =>
  canPlayThere(driftwave, m) ? [{ label: 'Play in Driftwave', action: () => playInDriftwave(m, t) }] : [];

// Puts what Driftwave is playing in Media and opens it at the same moment.
async function bringFromDriftwave() {
  try {
    const { path, name, time } = await wc.driftwave.take();
    if (!path) {
      setStatusHint('Driftwave has no file open now');
      return;
    }
    if (!wc.kindOf(path)) {
      setStatusHint(`WaveCut Pro can't open ${name}`);
      return;
    }
    addMedia([path], importFolder());
    const m = media.find((x) => x.path === path);
    while (media.includes(m) && !m.info && !m.error && !m.missing) await pause(20);
    if (!media.includes(m)) return; // taken out, or another project opened
    selectMedia(media.indexOf(m));
    if (src.m !== m || view.mode !== 'source') {
      setStatusHint(`Couldn't open ${name}`);
      return;
    }
    srcSeek(time);
    setStatusHint(`${name}, where Driftwave was. Mark In (I) and Out (O), then press , to insert`);
  } catch (e) {
    setStatusHint(errorText(e));
  }
}

// ---------- The button ----------

$('driftwave-btn').addEventListener('click', () => {
  const r = $('driftwave-btn').getBoundingClientRect();
  const help = driftwaveHelp(driftwave);
  openMenu(r.left, r.bottom + 4, [
    { heading: driftwaveHeading(driftwave) },
    help ? { label: help, disabled: true } : { label: 'Bring it in at this moment', action: bringFromDriftwave },
    { line: true },
    { label: 'Disconnect', action: () => turnDriftwave(false) },
  ]);
});

wc.driftwave.onStatus(showDriftwave);
if (localStorage.getItem(DRIFTWAVE_KEY) === 'on') turnDriftwave(true);
