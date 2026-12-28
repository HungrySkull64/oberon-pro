'use strict';
// The Speed window: how fast the selected clips play, at one speed or changing on the
// way (speed-graph.js), and whether they play backwards. Nothing changes until Apply.
// The sums are in speed.js and ramp.js.

// shape: the ramp, or null while there is one speed. picked: the point of it that the
// slider changes. at: how far into the clip the playhead is.
const speedDraft = { clips: [], speed: 1, shape: null, picked: 0, back: false, smooth: true, changed: false, at: 0.5 };

function openSpeed() {
  const clips = withLinked(selectedClips()).filter((c) => !isStill(c.m));
  if (!clips.length) {
    setStatusHint('Select a video or a sound on the timeline first');
    return;
  }
  activeMode().pause();
  const [c] = clips;
  const shape = c.ramp ? shapeOver(c.ramp, [c.in, c.out], c.back) : null;
  const at = crosses(c, tl.playhead) ? (mediaTime(c, tl.playhead) - firstOf(c)) / (lastOf(c) - firstOf(c)) : 0.5;
  Object.assign(speedDraft, { clips, speed: c.ramp ? 1 : speedOf(c), shape, back: !!c.back, at });
  // On from the start for a clip that wasn't slow yet.
  const picture = clips.find(canBeSmooth) || c;
  speedDraft.smooth = isSlowed(picture) ? !!picture.smooth : true;
  Object.assign(speedDraft, { picked: shape ? firstShown(shape) : 0, changed: false });
  $('speed').hidden = false;
  blockBehind($('speed'), true);
  renderSpeed();
  showGraphClip(draftClip());
  $('sp-slider').focus();
}

const firstShown = (shape) =>
  Math.max(
    0,
    shape.findIndex((p) => p.at >= 0 && p.at <= 1),
  );

function closeSpeed() {
  graph.film++; // no more pictures
  $('speed').hidden = true;
  blockBehind($('speed'), false);
}

const draftHow = ({ speed, shape, back, smooth } = speedDraft) => ({
  ...(shape ? { shape } : { speed }),
  back,
  smooth,
});

// The first clip as it would become.
function draftClip() {
  const c = { ...speedDraft.clips[0] };
  if (speedDraft.changed) setPlaying(c, draftHow());
  return c;
}

function applySpeed() {
  document.activeElement?.blur(); // a number still being typed counts
  const { clips, changed } = speedDraft;
  closeSpeed();
  if (!changed) return;
  commit();
  changeSpeed(clips, draftHow());
  timelineChanged();
  const [c] = clips;
  const usual = !c.back && !c.ramp && speedOf(c) === 1;
  setStatusHint(`Speed: ${speedLabel(c)}${usual ? ', as it was filmed' : ''}. What follows moved along`);
}

// Turns a clip, with its linked half, the other way round.
function turnRound(c) {
  const clips = withLinked([c]);
  commit();
  changeSpeed(clips, { back: !c.back });
  timelineChanged();
  setStatusHint(c.back ? 'Plays backwards, its sound too' : 'Plays forwards again');
}

// ---------- Changing the draft ----------

function changeSpeedDraft(change) {
  Object.assign(speedDraft, change, { changed: true });
  renderSpeed();
}

function draftSpeed(speed) {
  if (!(speed > 0)) renderSpeed();
  else if (!speedDraft.shape) changeSpeedDraft({ speed: goodSpeed(speed) });
  else {
    const { shape, picked } = speedDraft;
    changeSpeedDraft({ shape: shape.map((p, i) => (i === picked ? { ...p, v: goodSpeed(speed) } : p)) });
  }
}

function draftShape(kind) {
  const [c] = speedDraft.clips;
  const shape = rampShape(kind, c.out - c.in, speedDraft.at);
  // The slider is for the moment itself, if it has one.
  const picked = Math.max(
    0,
    shape.findIndex((p) => p.v === kind.moment),
  );
  changeSpeedDraft({ shape, picked });
}

// ---------- Drawing it ----------

function renderSpeed() {
  const { clips, shape, picked, back } = speedDraft;
  const [c] = clips;
  const speed = shape ? shape[picked].v : speedDraft.speed;
  const more = new Set(clips.map((x) => x.link || x)).size - 1;
  $('sp-name').textContent = more ? `${c.m.name} and ${more} more` : c.m.name;
  showPressed($('sp-steady'), !shape);
  showPressed($('sp-ramped'), !!shape);
  $('sp-presets').hidden = !!shape;
  $('sp-ramp').hidden = !shape;
  $('sp-slider').value = speedAlong(speed);
  $('sp-number').value = +speed.toFixed(2);
  $('sp-back').checked = back;
  $('sp-smooth').checked = speedDraft.smooth;
  $('sp-smooth-row').hidden = !clips.some(canBeSmooth) || !isSlowed(draftClip());
  $('sp-length').textContent = `${clockText(clipLen(c), 1)} becomes ${clockText(clipLen(draftClip()), 1)}`;
  for (const b of $('sp-presets').children) showPressed(b, +b.dataset.speed === speed);
  if (shape) showGraph(shape, picked);
}

function speedChip(text, action) {
  const b = make('button', 'ex-chip', text);
  b.addEventListener('click', () => {
    action();
    $('sp-slider').focus(); // so that Enter applies it
  });
  return b;
}

for (const speed of SPEED_PRESETS) {
  const b = speedChip(speedText(speed), () => draftSpeed(speed));
  b.dataset.speed = speed;
  $('sp-presets').append(b);
}
for (const kind of RAMP_SHAPES) {
  const b = speedChip(kind.name, () => draftShape(kind));
  b.title = kind.about;
  $('sp-shapes').append(b);
}

graph.changed = (shape, picked) => {
  if (shape === speedDraft.shape) {
    speedDraft.picked = picked;
    renderSpeed();
  } else changeSpeedDraft({ shape, picked });
};

$('sp-steady').addEventListener('click', () => speedDraft.shape && changeSpeedDraft({ shape: null }));
$('sp-ramped').addEventListener('click', () => speedDraft.shape || draftShape(RAMP_SHAPES[0]));
$('sp-back').addEventListener('change', (e) => {
  changeSpeedDraft({ back: e.target.checked });
  showGraphClip(draftClip());
});
$('sp-smooth').addEventListener('change', (e) => changeSpeedDraft({ smooth: e.target.checked }));
$('sp-slider').addEventListener('input', (e) => draftSpeed(roundSpeed(speedAt(+e.target.value))));
$('sp-number').addEventListener('change', (e) => draftSpeed(+e.target.value));
$('sp-cancel').addEventListener('click', closeSpeed);
$('sp-apply').addEventListener('click', applySpeed);

window.addEventListener(
  'keydown',
  (e) => {
    if ($('speed').hidden) return;
    if (!e.target.classList.contains('sp-point')) e.stopImmediatePropagation();
    if (e.key === 'Escape') closeSpeed();
    if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') applySpeed();
  },
  true,
);
