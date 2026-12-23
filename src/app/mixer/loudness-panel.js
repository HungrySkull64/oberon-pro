'use strict';
// The Loudness panel: how loud the edit is to people's ears, against what the place it is
// made for asks for. While playing it follows along; Measure listens to all of it at once.

const LOUD_GOAL_KEY = 'wavecut.loud-goal';
const LOUD_NUMBERS = [
  ['now', 'Now', 'LUFS', 'The last 3 seconds'],
  ['whole', 'Whole', 'LUFS', 'All of it together, pauses left out. This is what the number to aim for is about'],
  ['range', 'Range', 'LU', 'How far the quiet and the loud parts are apart. Speech is around 5, films 15 or more'],
  ['peak', 'Peak', 'dB', 'The highest point of the wave, also between samples. Above -1 it can crackle once uploaded'],
];
const LOUD_GRAPH = [-40, 0]; // LUFS from bottom to top

const loudnessPanel = {
  goal: LOUD_GOALS[localStorage.getItem(LOUD_GOAL_KEY)] ? localStorage.getItem(LOUD_GOAL_KEY) : 'online',
  measured: null, // see measureMix, with `same`: whether the edit still is as it was then
  job: null,
  drawnAt: 0,

  // The measurement, if nothing was changed since.
  current() {
    return this.measured?.same() ? this.measured : null;
  },
  numbers() {
    const m = this.current();
    const i = Math.floor(progClock() / LOUD_STEP) - 1;
    const powers = m?.powers || stripMeters.powers;
    const heard = m || { whole: wholeLoudness(powers), range: loudnessRange(powers), peak: null };
    return { ...heard, now: i >= 0 ? lufs(recentPower(powers, i, SHORT_STEPS)) : -Infinity };
  },

  says(m, goal) {
    if (this.job) return `${this.job.doing} ${Math.round(this.job.done * 100)}%`;
    return m ? loudnessAdvice(m, goal) : `Aim for ${goal.lufs} LUFS. Measure to see how loud the whole edit is`;
  },

  draw() {
    if (!$('loudness').offsetParent) return;
    const now = this.numbers();
    const heard = this.current() || stripMeters.powers.length;
    const known = !!heard && now.whole > -Infinity;
    $('loudness').classList.toggle('known', known);
    for (const [key] of LOUD_NUMBERS) {
      const v = now[key];
      $(`ld-${key}`).textContent = Number.isFinite(v) && v > -90 && known ? v.toFixed(1) : '–';
    }
    const goal = LOUD_GOALS[this.goal];
    const m = this.current();
    const busy = !!this.job;
    $('ld-says').textContent = this.says(m, goal);
    $('ld-measure').textContent = busy ? 'Stop' : 'Measure';
    $('ld-measure').disabled = !tl.clips.length;
    $('ld-fix').hidden = busy || !m || m.whole === -Infinity || isRight(goal, m, LOUD_NEAR / 2);
    drawLoudness(m?.powers || stripMeters.powers, goal);
  },

  // Runs `work` with a job that can be stopped, showing how far it is.
  async run(doing, work) {
    const job = { doing, done: 0, stopped: false };
    job.progress = (done) => {
      job.done = done;
      this.draw();
    };
    this.job = job;
    try {
      const m = await work(job);
      if (m.same()) this.measured = m;
      else setStatusHint('The edit was changed meanwhile. Measure it again');
    } catch (e) {
      if (!(e instanceof ExportStopped)) setStatusHint(`Could not measure: ${errorText(e)}`);
    } finally {
      this.job = null;
      this.draw();
    }
  },

  measure() {
    if (this.job) this.job.stopped = true;
    else {
      activeMode().pause();
      this.run('Listening…', measureMix);
    }
  },

  async fix() {
    const m = this.current();
    if (!m || this.job) return;
    activeMode().pause();
    const goal = LOUD_GOALS[this.goal];
    await this.run('Making it right…', (job) => bringMixTo(goal, m, job));
    lookChanged();
    if (this.current()) setStatusHint(`The whole mix is now at ${this.current().whole.toFixed(1)} LUFS`);
  },
};

// The loudness from the start to the end of the edit, with the goal as a line.
function drawLoudness(powers, goal) {
  const cv = $('ld-graph');
  const [w, h] = [cv.clientWidth, cv.clientHeight];
  if (!w || !h) return;
  const sharp = window.devicePixelRatio || 1;
  Object.assign(cv, { width: w * sharp, height: h * sharp });
  const g = cv.getContext('2d');
  g.scale(sharp, sharp);
  const [least, most] = LOUD_GRAPH;
  const y = (x) => h - within((x - least) / (most - least), [0, 1]) * h;
  const steps = Math.max(1, tlDuration() / LOUD_STEP);
  g.fillStyle = 'rgba(62, 230, 200, .14)';
  g.fillRect(0, y(goal.lufs + LOUD_NEAR), w, y(goal.lufs - LOUD_NEAR) - y(goal.lufs + LOUD_NEAR));
  for (let x = 0; x < w; x++) {
    const i = Math.floor(((x + 1) / w) * steps) - 1;
    if (i < 0 || powers[i] === undefined) continue;
    const loud = lufs(recentPower(powers, i, SHORT_STEPS));
    g.fillStyle = loud > goal.lufs + 6 ? '#8b7cff' : 'rgba(62, 230, 200, .7)';
    g.fillRect(x, y(loud), 1, h - y(loud));
  }
  g.fillStyle = '#8a8aa6';
  g.fillRect(0, Math.round(y(goal.lufs)), w, 1);
  g.font = '10px system-ui, sans-serif';
  g.fillText(`${goal.lufs}`, 3, y(goal.lufs) - 3);
  g.fillStyle = '#e8e8f2';
  g.fillRect(Math.round((progClock() / Math.max(LOUD_STEP, tlDuration())) * w), 0, 1, h);
}

function loudnessLoop(now) {
  requestAnimationFrame(loudnessLoop);
  if (now - loudnessPanel.drawnAt < (prog.playing ? 250 : 1000)) return;
  loudnessPanel.drawnAt = now;
  loudnessPanel.draw();
}

$('ld-numbers').append(
  ...LOUD_NUMBERS.map(([key, name, unit, about]) => {
    const box = make('div', `ld-number ${key}`);
    box.title = about;
    const value = make('b', '', '–');
    value.id = `ld-${key}`;
    box.append(make('span', '', name), value);
    sayAs(box, `${name}, in ${unit}`);
    return box;
  }),
);
fillSelect('ld-goal', LOUD_GOALS, loudnessPanel.goal);
$('ld-goal').addEventListener('change', (e) => {
  loudnessPanel.goal = e.target.value;
  localStorage.setItem(LOUD_GOAL_KEY, e.target.value);
  e.target.blur();
  loudnessPanel.draw();
});
for (const [id, act] of [
  ['ld-measure', 'measure'],
  ['ld-fix', 'fix'],
]) {
  $(id).addEventListener('click', () => {
    $(id).blur(); // a button that is turned off would swallow the shortcuts
    loudnessPanel[act]();
  });
}
$('ld-graph').addEventListener('click', (e) => {
  programSeek(snapFrame((e.offsetX / $('ld-graph').clientWidth) * tlDuration()));
});
requestAnimationFrame(loudnessLoop);
