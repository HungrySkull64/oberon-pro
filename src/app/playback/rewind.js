'use strict';
// Playing backwards. Video can only be decoded forwards, so this moves the playhead
// back on a clock as a drag would: with the small pictures (strips.js), and the sound
// around it at its normal pitch (scrub-sound.js).
const rewind = { on: false, from: 0, began: 0 };

// Call with setPace done, also to change it on the way.
function startRewind() {
  Object.assign(rewind, { on: true, from: activeMode().time(), began: performance.now() });
  refreshTransport();
}

function stopRewind() {
  if (!rewind.on) return;
  rewind.on = false;
  endScrubSound();
}

// Moves on: `show` puts the viewer at a time without stopping.
function rewindTick(show) {
  const t = Math.max(0, rewind.from + ((performance.now() - rewind.began) / 1000) * pace.speed);
  show(t);
  if (t > 0) soundFollows(t, true);
  else activeMode().pause();
}
