'use strict';
// The Sound space (panels/spaces.js): going into it, and out again.

function toggleSoundSpace() {
  toggleSpace('Sound');
  if (!inSpace('Sound')) return;
  if (view.mode === 'source') setMode('timeline');
  showLibraryTab('audio');
  // The timeline is low here: bring the sound tracks into sight.
  const first = headsEl.querySelector('.tl-head.audio');
  if (first) tlBody.scrollTop = first.offsetTop - headsEl.firstElementChild.offsetHeight;
}

$('sound-btn').addEventListener('click', () => {
  $('sound-btn').blur();
  toggleSoundSpace();
});
