'use strict';
// The Touch up window's picture of what it found: a waveform with the cuts marked
// on it, and a list where each cut can be heard and left out.

const LISTEN_AROUND = 1.2; // seconds heard before and after a cut

const cutText = {
  words: (c) => `Taken out: “${c.text}”`,
  start: () => 'Loose start',
  end: () => 'Loose end',
  pause: (c) => `Long pause, ${c.length.toFixed(1)} s down to ${c.keep} s`,
  um: (c) => `“${c.text}”`,
  noise: () => 'A sound that isn’t a word',
  again: (c) => (c.sure || c.over ? 'Started again: ' : 'Said twice, maybe on purpose: ') + `“${c.text}”`,
};

// peaks: how loud it is, over `range`.
function drawFound({ peaks, range }, cuts) {
  const cv = $('tu-wave');
  cv.width = cv.clientWidth * devicePixelRatio;
  cv.height = cv.clientHeight * devicePixelRatio;
  const g = cv.getContext('2d');
  const [a, b] = range;
  const x = (t) => ((t - a) / (b - a)) * cv.width;
  g.fillStyle = 'rgba(62, 230, 200, .6)';
  const most = Math.max(0.05, loudestIn(peaks, WAVE_PER_SECOND, a, b));
  for (let i = 0; i < cv.width; i++) {
    const t = a + (i / cv.width) * (b - a);
    const loud = loudestIn(peaks, WAVE_PER_SECOND, t, t + (b - a) / cv.width) / most;
    const h = Math.max(1, loud * (cv.height - 4));
    g.fillRect(i, (cv.height - h) / 2, 1, h);
  }
  for (const c of cuts) {
    g.fillStyle = c.on ? 'rgba(11, 11, 18, .8)' : 'rgba(138, 138, 166, .18)';
    g.fillRect(x(c.from), 0, Math.max(2, x(c.to) - x(c.from)), cv.height);
    g.fillStyle = c.on ? '#8b7cff' : '#8a8aa6';
    g.fillRect(x(c.from), 0, Math.max(2, x(c.to) - x(c.from)), 3 * devicePixelRatio);
  }
}

// changed(c) is called when a cut is ticked or unticked. hear(from, to) gives the sound there.
function listFound({ hear, range }, cuts, changed) {
  const rows = cuts.map((c) => {
    const row = make('div', `tu-cut${c.on ? '' : ' off'}`);
    const label = make('label');
    const box = make('input');
    box.type = 'checkbox';
    box.checked = c.on;
    box.addEventListener('change', () => {
      c.on = box.checked;
      row.classList.toggle('off', !c.on);
      changed(c);
    });
    const text = make('span', 'tu-text', cutText[c.kind](c) + (c.over ? ' (someone else talks here)' : ''));
    text.title = text.textContent;
    label.append(box, make('time', '', clockText(c.from - range[0], 1)), text);
    const play = make('button', 'tool', '▶');
    play.title = 'Hear this part as it is now';
    sayAs(play, `Hear ${text.textContent}`);
    showPressed(play, false);
    play.addEventListener('click', () => hearCut(hear, c, play));
    row.append(label, play);
    return row;
  });
  $('tu-list').replaceChildren(...rows);
}

// ---------- Hearing one ----------

const cutHeard = { button: null, sources: [], timer: 0 };

function stopCut() {
  clearTimeout(cutHeard.timer);
  stopSources(cutHeard.sources);
  if (cutHeard.button) showPressed(cutHeard.button, false).textContent = '▶';
  cutHeard.button = null;
}

async function hearCut(hear, c, button, around = LISTEN_AROUND) {
  const again = cutHeard.button === button;
  stopCut();
  if (again) return;
  cutHeard.button = button;
  showPressed(button, true).textContent = '■';
  await audioOut();
  const s = await hear(Math.max(0, c.from - around), c.to + around);
  if (cutHeard.button !== button) return; // stopped, or another one was pressed
  if (s) scheduleSamples(s, s.length / 2, audioCtx.currentTime + 0.05, null, cutHeard.sources);
  cutHeard.timer = setTimeout(stopCut, s ? (s.length / 2 / AUDIO_RATE) * 1000 + 100 : 0);
}
