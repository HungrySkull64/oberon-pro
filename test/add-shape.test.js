'use strict';
// Adding text when no track can take it: it says so, and changes nothing.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

test('without a free track nothing is added, and Undo and Redo stay as they were', () => {
  const said = [];
  const nothing = () => {};
  const window = {
    $: () => ({ addEventListener: nothing }),
    project: { fps: 30, w: 1920, h: 1080 },
    unitFrame: () => ({ w: 1920, h: 1080 }),
    STILL_SECONDS: 5,
    setMode: nothing,
    activeMode: () => ({ pause: nothing }),
    editWords: () => said.push('typing'),
    setStatusHint: (text) => said.push(text),
  };
  const files = ['timeline/tracks.js', 'timeline/timeline.js', 'shapes/add.js'];
  const { tl, TRACKS, addTrack, addText } = load(files, ['tl', 'TRACKS', 'addTrack', 'addText'], window);
  while (addTrack('video')); // as many as there can be
  for (const track of TRACKS) track.lock = true;
  tl.redo.push('something undone');
  addText();
  assert.deepStrictEqual(said, ['There is no free video track to put it on']);
  assert.strictEqual(tl.clips.length + tl.undo.length, 0);
  assert.strictEqual(tl.redo.length, 1);
});
