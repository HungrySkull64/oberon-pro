'use strict';
// The last step of the Touch up window: with everything done, it listens to the finished mix,
// has what is too loud turned down (too-loud.js), and shows where that was. The window
// is window.js; which of its parts show goes by its data-stage.

const loudCheck = { job: null, moments: [], next: null };

function setTouchStage(stage) {
  $('touchup').dataset.stage = stage;
  $('tu-cancel').textContent = stage === 'checking' ? 'Skip this' : 'Cancel';
  $('tu-go').textContent = stage === 'checked' ? 'Done' : 'Touch up';
}

// Gives the moments found in this stretch of the timeline, or null if it was skipped or
// didn't work. The clips it may change are the selected ones: all that was touched up.
async function checkLoud(span) {
  const job = { stopped: false, progress: (done) => showListening(done, 'Listening for moments that are too loud…') };
  loudCheck.job = job;
  setTouchStage('checking');
  job.progress(0);
  $('tu-note').textContent = 'The touch-up is done. This is only about moments that are too loud.';
  $('tu-cancel').focus();
  try {
    return await tameLoud(span, selectedClips(), job);
  } catch (e) {
    if (!(e instanceof ExportStopped)) setStatus(`Listening for too-loud moments: ${errorText(e)}`);
    return null;
  } finally {
    loudCheck.job = null;
    $('tu-listening').hidden = true;
    lookChanged();
  }
}

const countMoments = (list) => `${list.length} too-loud ${list.length === 1 ? 'moment' : 'moments'}`;

// One line on what it did, for the status bar and the window.
function loudText(moments) {
  const [left, done] = [true, false].map((x) => moments.filter((m) => m.left === x));
  const parts = [];
  if (done.length) parts.push(`${countMoments(done)} turned down`);
  if (left.length) parts.push(`${countMoments(left)} left`);
  return parts.join(', ');
}

// Shows them, until Done is pressed: then next() goes on.
function showLoud(moments, next) {
  Object.assign(loudCheck, { moments, next });
  setTouchStage('checked');
  $('tu-moments').replaceChildren(...moments.map(loudRow));
  $('tu-note').textContent = `${loudText(moments)}. The rest is as loud as before.`;
  $('tu-go').focus();
}

function loudRow(m) {
  const row = make('div', 'tu-cut');
  const over = `${Math.max(0.1, m.db).toFixed(1)} dB too loud`;
  const says = m.left ? `${over}, left: it comes from a clip that isn’t part of this` : `Was ${over}, turned down here`;
  const text = make('span', 'tu-text', says);
  text.title = says;
  const play = make('button', 'tool', '▶');
  play.title = 'Hear this part as it is now';
  sayAs(play, `Hear ${clockText(m.from, 1)}: ${says}`);
  showPressed(play, false);
  play.addEventListener('click', () => hearCut(hearMix, m, play));
  row.append(make('time', '', clockText(m.from, 1)), text, play);
  return row;
}

// The finished mix from one time to another.
async function hearMix(from, to) {
  const lead = Math.min(from, LOUD_LEAD);
  const out = new Float32Array(2 * Math.round((lead + to - from) * AUDIO_RATE));
  let at = 0;
  await readMix(from - lead, out.length / 2, { stopped: false, progress() {} }, (s) => {
    out.set(s, at);
    at += s.length;
  });
  return out.subarray(2 * Math.round(lead * AUDIO_RATE));
}

// The window is closed while it listens, or shows what it found. Gives whether it was.
function closeLoud() {
  if (loudCheck.job) {
    loudCheck.job.stopped = true;
    return true;
  }
  const { next } = loudCheck;
  loudCheck.next = null;
  next?.();
  return !!next;
}
