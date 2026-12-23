'use strict';
// The Isolate button above the timeline: what of a clip to keep, or to hide. A person or a thing is
// picked on the picture (picking.js), a shape is an effect that cuts the clip to it, and
// text is a layer over the clip that shows it only inside the letters.

const isolateSubject = () => addFx({ kind: 'video', type: 'isolate' });
const blurSubject = () => addFx({ kind: 'video', type: 'cover' });

// The picture an item of the menu works on: the selected clip's, or the one at the playhead.
const clipToIsolate = (item) => clipsForFx(item).map((c) => fxTarget(c, item))[0];

function isolateInShape(shape) {
  const item = { kind: 'video', type: 'cutout', params: { shape } };
  const c = clipToIsolate(item);
  const old = c && !trackLocked(c.track) && findEffect(c, 'cutout');
  if (old) {
    adjust.focus = old.id;
    changeEffects(c, withParam(c.effects, old.id, 'shape', shape));
    revealPanel('fx');
  } else addFx(item);
  if (c) setStatusHint('Drag the frame on the picture to place it, or its corners to resize it');
}

function isolateInText() {
  const item = { kind: 'video', type: 'cutout' };
  const c = clipToIsolate(item);
  const why = c ? fxRefusal(c, item) : 'Select a clip on the timeline first';
  if (why) {
    setStatusHint(why);
    return;
  }
  const wide = Math.round(unitFrame(project).w * 0.9);
  if (!addMade('text', { use: 'keep', wide, size: 320, weight: '900' }, c)) return;
  setStatusHint('Type your words: the clip shows inside them');
  editWords();
}

function openIsolateMenu() {
  const r = $('t-isolate').getBoundingClientRect();
  const c = clipToIsolate({ kind: 'video', type: 'isolate' });
  const picked = c && findEffect(c, 'isolate')?.params.reel;
  openMenu(r.left, r.bottom + 2, [
    { heading: 'Keep only…' },
    {
      label: picked ? 'Correct the subject…' : 'A person or a thing…',
      title: 'Click it on the picture, and it is followed through the clip',
      action: isolateSubject,
    },
    { label: 'What is inside text', title: 'The clip shows only inside the letters', action: isolateInText },
    { heading: 'Hide' },
    {
      label: 'Blur a face or a thing…',
      title: 'Click it on the picture, and it stays blurred wherever it goes',
      action: blurSubject,
    },
    { heading: 'What is inside a shape' },
    ...SHAPE_KINDS.map(([shape, label]) => ({ label, action: () => isolateInShape(shape) })),
  ]);
}

$('t-isolate').addEventListener('click', openIsolateMenu);
