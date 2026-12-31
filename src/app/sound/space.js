'use strict';
// The Sound space (panels/spaces.js): going into it, and out again.

let videoWasAway = false; // before going in

function toggleSoundSpace() {
  toggleSpace('Sound');
  if (!inSpace('Sound')) {
    putVideoAway(videoWasAway);
    return;
  }
  if (view.mode === 'source') setMode('timeline');
  showLibraryTab('audio');
  // The timeline is low here, and this is about the sound tracks.
  videoWasAway = trackRoom.away;
  putVideoAway(true);
}

$('sound-btn').addEventListener('click', () => {
  $('sound-btn').blur();
  toggleSoundSpace();
});
