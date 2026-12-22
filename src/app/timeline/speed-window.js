'use strict';
// The Speed window: how fast the selected clips play. Nothing changes until Apply.
// The sums are in speed.js.
const speedDraft = { clips: [], speed: 1 };

function openSpeed() {
  const clips = withLinked(selectedClips()).filter((c) => !isStill(c.m));
  if (!clips.length) {
    setStatusHint('Select a video or a sound on the timeline first');
    return;
  }
  activeMode().pause();
  Object.assign(speedDraft, { clips, speed: speedOf(clips[0]) });
  renderSpeed();
  $('speed').hidden = false;
  blockBehind($('speed'), true);
  $('sp-slider').focus();
}

function closeSpeed() {
  $('speed').hidden = true;
  blockBehind($('speed'), false);
}

function applySpeed() {
  document.activeElement?.blur(); // a number still being typed counts
  const { clips, speed } = speedDraft;
  closeSpeed();
  if (clips.every((c) => speedOf(c) === speed)) return;
  commit();
  changeSpeed(clips, speed);
  timelineChanged();
  setStatusHint(`Speed: ${speedText(speed)}${speed === 1 ? ', as it was filmed' : ''}. What follows moved along`);
}

function draftSpeed(speed) {
  if (speed > 0) speedDraft.speed = goodSpeed(speed);
  renderSpeed();
}

function renderSpeed() {
  const { clips, speed } = speedDraft;
  const [c] = clips;
  const more = new Set(clips.map((x) => x.link || x)).size - 1;
  $('sp-name').textContent = more ? `${c.m.name} and ${more} more` : c.m.name;
  $('sp-slider').value = speedAlong(speed);
  $('sp-number').value = speed;
  $('sp-length').textContent = `${clockText(clipLen(c), 1)} becomes ${clockText(lengthAt(c, speed), 1)}`;
  for (const b of $('sp-presets').children) b.classList.toggle('on', +b.dataset.speed === speed);
}

for (const speed of SPEED_PRESETS) {
  const b = make('button', 'ex-chip', speedText(speed));
  b.dataset.speed = speed;
  b.addEventListener('click', () => {
    draftSpeed(speed);
    $('sp-slider').focus(); // so that Enter applies it
  });
  $('sp-presets').append(b);
}

$('sp-slider').addEventListener('input', (e) => {
  const speed = speedAt(+e.target.value);
  // Easy to land on the round ones.
  draftSpeed(SPEED_PRESETS.find((x) => Math.abs(speed / x - 1) < 0.03) ?? speed);
});
$('sp-number').addEventListener('change', (e) => draftSpeed(+e.target.value));
$('sp-cancel').addEventListener('click', closeSpeed);
$('sp-apply').addEventListener('click', applySpeed);

window.addEventListener(
  'keydown',
  (e) => {
    if ($('speed').hidden) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') closeSpeed();
    if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') applySpeed();
  },
  true,
);
