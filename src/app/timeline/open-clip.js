'use strict';
// Double-clicking a clip on the timeline opens it: a sequence on the timeline, a
// sound in the Sound panel. The first click draws the clips again, after which the
// page no longer tells of a double-click by itself, so the clicks are timed here.
const DOUBLE_CLICK = 500; // ms
const lastClick = { id: null, at: -Infinity };

// Call when clip c was clicked, not dragged.
function clickedClip(c, now) {
  const again = lastClick.id === c.id && now - lastClick.at < DOUBLE_CLICK;
  Object.assign(lastClick, { id: again ? null : c.id, at: now });
  if (!again) return;
  if (isSequence(c.m)) showSequence(c.m);
  else if (trackKind(c.track) === 'audio') openSoundPanel(c);
}
