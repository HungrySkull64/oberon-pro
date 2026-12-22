'use strict';
// The guess of where files dragged in from the computer will land.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

function dropped() {
  const names = ['draggedKind', 'dropLabel', 'dropGuessLength', 'dropTrackFor', 'addTrack'];
  return load(['timeline/tracks.js', 'timeline/timeline.js', 'timeline/dropped-files.js'], names, {
    project: { fps: 30 },
    STILL_SECONDS: 5,
    renderTimeline() {},
    programEdited() {},
    checkPlaced() {},
    renderEffects() {},
  });
}

test('file types become video, sound or picture', () => {
  const d = dropped();
  assert.deepStrictEqual(['video/mp4', 'audio/mpeg', 'image/png', '', undefined].map(d.draggedKind), [
    'video',
    'audio',
    'image',
    'video',
    'video',
  ]);
});

test('the label counts what is being dragged', () => {
  const d = dropped();
  assert.strictEqual(d.dropLabel(['video']), '1 video');
  assert.strictEqual(d.dropLabel(['audio', 'audio']), '2 sound files');
  assert.strictEqual(d.dropLabel(['image', 'video', 'audio']), '3 files');
});

test('pictures have a known length, the rest are a guess', () => {
  const d = dropped();
  assert.deepStrictEqual({ ...d.dropGuessLength(['image', 'image']) }, { len: 10, known: true });
  assert.deepStrictEqual({ ...d.dropGuessLength(['video', 'image']) }, { len: 10, known: false });
});

test('files land on the track under the mouse when it fits', () => {
  const d = dropped();
  assert.strictEqual(d.dropTrackFor('video', 'V2'), 'V2');
  assert.strictEqual(d.dropTrackFor('audio', 'A3'), 'A3');
  assert.strictEqual(d.dropTrackFor('video', 'A2'), 'A2'); // sound only
  assert.strictEqual(d.dropTrackFor('audio', 'V2'), 'A1');
  assert.strictEqual(d.dropTrackFor('image', 'A1'), 'V1');
  assert.strictEqual(d.dropTrackFor('image', null), 'V1');
});
