'use strict';
// The Reframe button beside the project's shape: another version of the whole edit in another
// shape, or only the selected clip.

const REFRAME_SHAPES = {
  '9:16': { name: 'vertical', label: 'Vertical 9:16', title: 'For TikTok, Reels and Shorts' },
  '4:5': { name: 'portrait', label: 'Portrait 4:5', title: 'For Instagram posts' },
  '1:1': { name: 'square', label: 'Square 1:1', title: 'For feeds' },
  '16:9': { name: 'landscape', label: 'Landscape 16:9', title: 'For YouTube and television' },
};

// Copies the sequence on stage into one of another shape and opens it. The first stays as
// it is.
function makeVersion(shape) {
  const { now } = stage;
  const from = { ...project };
  duplicateSequence(now);
  renameSequence(stage.now, `${now.name} ${REFRAME_SHAPES[shape].name}`);
  const to = readSettings({ ...from, ...shapeSize(shape, Math.min(from.w, from.h)) });
  const { clips, reframed } = clipsRefitted(tl.clips, from, to);
  tl.clips = clips;
  Object.assign(project, to);
  showSettings();
  revealPanel('viewer');
  timelineChanged();
  for (const c of reframed) watchClip(c, findEffect(c, 'reframe').id);
  if (!watching.list.length) setStatusHint(`${stage.now.name} is ready. ${now.name} is as it was`);
}

const reframeClip = () => addFx({ kind: 'video', type: 'reframe' });

function openReframeMenu() {
  const r = $('reframe-btn').getBoundingClientRect();
  const shapes = Object.entries(REFRAME_SHAPES).filter(([shape]) => shape !== project.preset);
  const c = clipToIsolate({ kind: 'video', type: 'reframe' });
  const old = c && findEffect(c, 'reframe');
  openMenu(r.left, r.bottom + 2, [
    { heading: 'Make another version, this one stays' },
    ...shapes.map(([shape, { label, title }]) => ({
      ...{ label, title, disabled: !tl.clips.length },
      action: () => makeVersion(shape),
    })),
    { heading: 'Only the selected clip' },
    old
      ? { label: 'Follow something else…', disabled: !canWatch(c), action: () => pickSubject(c, old.id) }
      : { label: 'Fill the frame and follow its subject', disabled: !c, action: reframeClip },
  ]);
}

$('reframe-btn').addEventListener('click', openReframeMenu);
