'use strict';
// The edits the speed check plays and exports: sequences that are never part of the
// project, so nothing of the person's work is touched. They are played by the same code
// as a sequence placed in another (sequences/player.js). No page elements here.

// Media for a video that isn't in the media bin.
const checkMedia = (path, info) => ({ path, name: 'Test video', kind: 'video', info, error: null, folder: null });

// An empty one of 1080p, laid out by `put`.
function checkSequence(m, put) {
  const settings = { ...readSettings({ w: 1920, h: 1080, rate: `${CHECK_FPS}/1` }), unknownEffects: [] };
  const s = makeSequence(0, 'Speed check', { settings });
  inSequence(s, () => put(m));
  const { duration } = m.info;
  const video = { width: 1920, height: 1080, fpsNum: CHECK_FPS, fpsDen: 1, codec: 'sequence', depth: 8 };
  s.info = { duration, video, audio: null };
  return s;
}

// What many edits come down to: a graded video with a glow, a smaller one in the corner
// and a title.
function typicalEdit(m) {
  const { duration } = m.info;
  const clip = (media, track, effects) => ({ ...newClip(media, track, 0, 0, duration), effects });
  tl.clips.push(
    clip(m, 'V1', [
      makeEffect('light', { exposure: 0.2, contrast: 20 }),
      makeEffect('curves', { all: '0 0, 25 20, 75 82, 100 100' }),
      makeEffect('glow'),
    ]),
    clip(m, 'V2', [makeEffect('transform', { x: 600, y: 300, scale: 30 })]),
    clip(MADE_MEDIA, 'V3', [makeEffect('text', { words: 'Speed check' })]),
  );
}
