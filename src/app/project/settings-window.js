'use strict';
// The Project settings window: what the project is made in. Nothing changes until
// Apply. How the preview is drawn is not here, as that belongs to the computer.
const draft = { set: null }; // the settings as shown in the window

function openSettings() {
  if (!$('export').hidden || !$('settings').hidden) return;
  activeMode().pause();
  draft.set = { ...project };
  renderSettings();
  $('settings').hidden = false;
  blockBehind($('settings'), true);
  $('ps-shape').focus();
}

function closeSettings() {
  $('settings').hidden = true;
  blockBehind($('settings'), false);
}

function applySettings() {
  document.activeElement?.blur(); // a number still being typed counts
  closeSettings();
  changeSettings(draft.set);
}

function changeDraft(set) {
  draft.set = readSettings({ ...draft.set, ...set });
  renderSettings();
}

function renderSettings() {
  $('ps-title').textContent = sequences.length > 1 ? `Settings of ${stage.now.name}` : 'Project settings';
  const s = draft.set;
  const short = Math.min(s.w, s.h);
  const known = s.preset !== 'custom';
  const labels = (list) => Object.fromEntries(Object.entries(list).map(([k, x]) => [k, x.label]));
  fillSelect('ps-shape', { ...labels(SHAPES), ...(!known && { custom: 'Custom' }) }, s.preset);
  const listed = known && Object.hasOwn(PROJECT_SIZES, short);
  fillSelect('ps-size', { ...PROJECT_SIZES, ...(!listed && { custom: 'Custom' }) }, listed ? short : 'custom');
  $('ps-w').value = s.w;
  $('ps-h').value = s.h;
  fillSelect('ps-rate', EXPORT_RATES, s.rate);
  $('ps-volume').value = s.volume;
  $('ps-volume-text').textContent = `${s.volume > 0 ? '+' : ''}${s.volume} dB`;
  fillSelect('ps-mono', { false: 'Stereo', true: 'Mono (the same on both sides)' }, String(s.mono));
  fillSelect('ps-sound-rate', SOUND_RATES, s.soundRate);
  for (const [i, b] of [...$('ps-presets').children].entries()) {
    const { set } = PROJECT_PRESETS[i];
    b.classList.toggle(
      'on',
      Object.keys(set).every((k) => set[k] === s[k]),
    );
  }
  const m = videoToMatch();
  $('ps-match').hidden = !m;
  if (m) $('ps-match').textContent = `Match ${m.name}`;
  // The frame's shape, drawn small.
  const k = 54 / Math.max(s.w, s.h);
  $('ps-frame').style.width = `${s.w * k}px`;
  $('ps-frame').style.height = `${s.h * k}px`;
}

// The video to take the size from: the selected one, else the first in the edit
// or in Media.
function videoToMatch() {
  const items = [...selectedClips(), ...tl.clips].map((c) => c.m);
  return [...items, ...media].find((m) => m.kind === 'video' && m.info && m.info.video);
}

// ---------- Controls ----------

for (const p of PROJECT_PRESETS) {
  const b = make('button', 'ex-chip', p.label);
  b.addEventListener('click', () => changeDraft(p.set));
  $('ps-presets').append(b);
}

const onPick = (id, use) => $(id).addEventListener('change', (e) => use(e.target.value));
onPick('ps-shape', (shape) => shape !== 'custom' && changeDraft(shapeSize(shape, Math.min(draft.set.w, draft.set.h))));
onPick('ps-size', (short) => {
  if (short === 'custom') return;
  changeDraft(shapeSize(draft.set.preset === 'custom' ? '16:9' : draft.set.preset, +short));
});
onPick('ps-w', (w) => changeDraft({ w: +w || draft.set.w }));
onPick('ps-h', (h) => changeDraft({ h: +h || draft.set.h }));
onPick('ps-rate', (rate) => changeDraft({ rate }));
onPick('ps-mono', (mono) => changeDraft({ mono: mono === 'true' }));
onPick('ps-sound-rate', (rate) => changeDraft({ soundRate: rate }));
$('ps-volume').addEventListener('input', (e) => changeDraft({ volume: +e.target.value }));
$('ps-volume').addEventListener('dblclick', () => changeDraft({ volume: 0 }));
$('ps-swap').addEventListener('click', () => changeDraft({ w: draft.set.h, h: draft.set.w }));
$('ps-match').addEventListener('click', () => changeDraft(settingsOfVideo(videoToMatch().info.video)));
$('ps-cancel').addEventListener('click', closeSettings);
$('ps-apply').addEventListener('click', applySettings);
$('format').addEventListener('click', openSettings);

window.addEventListener(
  'keydown',
  (e) => {
    if ($('settings').hidden) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') closeSettings();
    if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') applySettings();
  },
  true,
);
