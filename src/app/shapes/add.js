'use strict';
// Adding text and shapes: the buttons above the timeline, and where a new one goes.

// Puts new text or a new shape at the playhead, over whatever is there, or over all of
// clip `on`. Says whether there was a track for it.
function addMade(type, params = {}, on = null) {
  setMode('timeline');
  activeMode().pause();
  const start = on ? on.start : snapFrame(tl.playhead);
  const end = on ? clipEnd(on) : start + STILL_SECONDS;
  const before = snapshot();
  const track = trackOnTop(start, end);
  if (!track) {
    setStatusHint('There is no free video track to put it on');
    return false;
  }
  commit(before);
  const e = makeEffect(type, params);
  const c = { ...newClip(MADE_MEDIA, track, start, 0, end - start), effects: [e] };
  tl.clips.push(c);
  tl.selected = new Set([c.id]);
  adjust.focus = e.id;
  timelineChanged();
  lanesEl.querySelector(`[data-id="${c.id}"]`).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  revealPanel('fx');
  return true;
}

function addText() {
  // Lines that fit a tall picture too.
  if (!addMade('text', { wide: Math.round(unitFrame(project).w * 0.85) })) return;
  setStatusHint('Type your words. Drag the text on the picture to move it');
  editWords();
}

function addShape(shape) {
  if (addMade('shape', { shape })) setStatusHint('Drag it on the picture to move it, or its corners to resize it');
}

const cutToAShape = () => addFx({ kind: 'video', type: 'cutout' });

function openShapeMenu() {
  const r = $('t-shape').getBoundingClientRect();
  openMenu(r.left, r.bottom + 2, [
    { heading: 'Put a shape on top' },
    ...SHAPE_KINDS.map(([shape, label]) => ({ label, action: () => addShape(shape) })),
    { line: true },
    {
      label: 'Cut the clip to a shape',
      title: 'Keep only a circle, or any other shape, of the selected clip',
      action: cutToAShape,
    },
  ]);
}

$('t-text').addEventListener('click', addText);
$('t-shape').addEventListener('click', openShapeMenu);
