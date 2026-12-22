'use strict';
// Copying clips and pasting them: where they go, and which tracks refuse them.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const nothing = () => {};
function editor() {
  const said = [];
  const window = {
    project: { fps: 30 },
    renderTimeline: nothing,
    renderEffects: nothing,
    programEdited: nothing,
    checkPlaced: nothing,
    stage: {},
    useSettings: nothing,
    programSeek: nothing,
    setStatusHint: (text) => said.push(text),
  };
  const scripts = ['tracks', 'timeline', 'links', 'edits', 'clipboard'].map((f) => `timeline/${f}.js`);
  const names = ['tl', 'trackById', 'addTrack', 'removeTrack', 'copySelected', 'cutSelected', 'paste', 'undo'];
  return { ...load(scripts, names, window), said };
}
const song = { name: 'song.mp3', kind: 'audio', info: { audio: {}, duration: 10 } };
const clip = (id, track, start) => ({ id, m: song, track, start, in: 0, out: 2, effects: [], tin: 0, tout: 0 });
const places = (e) => plain(e.tl.clips.map((c) => [c.track, c.start]));

function withCopied(...clips) {
  const e = editor();
  e.tl.clips = clips;
  e.tl.nextId = 10;
  e.tl.selected = new Set(clips.map((c) => c.id));
  e.copySelected();
  e.tl.playhead = 4;
  return e;
}

test('clips are pasted at the playhead, as far apart as they were', () => {
  const e = withCopied(clip(1, 'A1', 0), clip(2, 'A2', 1));
  e.paste();
  assert.deepStrictEqual(places(e).slice(2), [
    ['A1', 4],
    ['A2', 5],
  ]);
});

test('nothing is pasted on a locked track', () => {
  const e = withCopied(clip(1, 'A1', 0), clip(2, 'A2', 0));
  e.trackById('A1').lock = true;
  e.paste();
  assert.deepStrictEqual(places(e).slice(2), [['A2', 4]]);
  e.undo();
  e.trackById('A2').lock = e.trackById('A1').lock = true;
  const steps = e.tl.undo.length;
  e.paste();
  assert.strictEqual(e.tl.clips.length, 2);
  assert.strictEqual(e.tl.undo.length, steps, 'and there is nothing to undo');
  assert.match(e.said.at(-1), /locked/);
});

test('clips from a track that is gone go on the first one of its kind', () => {
  const e = editor();
  e.addTrack('audio');
  e.tl.clips = [clip(1, 'A4', 0)];
  e.tl.selected = new Set([1]);
  e.cutSelected();
  assert.strictEqual(e.removeTrack('A4'), null);
  e.paste();
  assert.deepStrictEqual(places(e), [['A1', 0]]);
});
