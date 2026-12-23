'use strict';
// The Accessibility window: text size and calm animations (comfort.js). A choice
// counts at once, so it can be judged by looking at the app.

function useComfort() {
  wc.setTextSize(comfort.size);
  document.documentElement.classList.toggle('calm', calmMotion());
  for (const b of $('cf-sizes').children) showPressed(b, +b.dataset.size === comfort.size);
  $('cf-calm').checked = calmMotion();
}

function changeComfort(change) {
  Object.assign(comfort, change);
  localStorage.setItem(COMFORT_KEY, JSON.stringify(comfort));
  useComfort();
}

function openComfort() {
  $('comfort').hidden = false;
  blockBehind($('comfort'), true);
  $('cf-sizes').querySelector('.on').focus();
}

function closeComfort() {
  $('comfort').hidden = true;
  blockBehind($('comfort'), false);
}

for (const [size, name] of TEXT_SIZES) {
  const b = make('button', 'ex-chip', name);
  b.dataset.size = size;
  b.style.fontSize = `${12 * size}px`;
  b.addEventListener('click', () => changeComfort({ size }));
  $('cf-sizes').append(b);
}
$('cf-calm').addEventListener('change', (e) => changeComfort({ calm: e.target.checked }));
$('cf-done').addEventListener('click', closeComfort);
computerIsCalm.addEventListener('change', useComfort);

window.addEventListener(
  'keydown',
  (e) => {
    if ($('comfort').hidden) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') closeComfort();
  },
  true,
);

useComfort();
