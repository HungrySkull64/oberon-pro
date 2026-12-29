'use strict';
// The timeline's edits (src/app/timeline/): what each one does to the clips,
// without the window. Clips are written "track file start-end".
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const nothing = () => {};
const video = (name, duration = 10) => ({ name, kind: 'video', info: { duration, audio: {} } });

// A fresh timeline with these clips on it: [track, file, start, end].
function timelineWith(...clips) {
  const window = {
    project: { fps: 30 },
    STILL_SECONDS: 5,
    renderTimeline: nothing,
    renderEffects: nothing,
    renderRuler: nothing,
    refreshTransport: nothing,
    programEdited: nothing,
    checkPlaced: nothing,
    useSettings: nothing,
    programSeek: nothing,
    followPlayhead: nothing,
    setStatusHint: nothing,
    cantPlace: () => false,
    setMode: nothing,
    markedPart: (m) => ({ from: 0, to: m.info.duration }),
    src: { m: null },
    $: () => ({ addEventListener: nothing }),
  };
  const names = [
    ...['tl', 'undo', 'redo', 'addClip', 'splitAt', 'clearRange', 'deleteSelected', 'timelineChanged'],
    ...['sourceToTimeline', 'liftExtract', 'rippleTrimToPlayhead', 'addTransitions'],
  ];
  const t = load(
    [
      ...['tracks', 'timeline', 'links', 'edits', 'commands'].map((f) => `timeline/${f}.js`),
      ...['fx/transition-settings.js', 'fx/transition-span.js'],
    ],
    names,
    window,
  );
  for (const [track, file, start, end] of clips) t.addClip(video(file), track, start, 0, end - start);
  t.tl.selected.clear();
  t.source = window.src;
  t.show = () => {
    const line = (c) => `${c.track} ${c.m.name} ${+c.start.toFixed(3)}-${+(c.start + c.out - c.in).toFixed(3)}`;
    return plain(t.tl.clips.map(line)).sort();
  };
  return t;
}

test('a clip dropped over another overwrites what it covers', () => {
  const t = timelineWith(['V1', 'a', 0, 6], ['V1', 'b', 2, 4]);
  assert.deepStrictEqual(t.show(), ['V1 a 0-2', 'V1 a 4-6', 'V1 b 2-4']);
  const tail = t.tl.clips.find((c) => c.start === 4);
  assert.strictEqual(tail.in, 4, 'the piece after it carries on from the right moment');
});

test('cutting splits only the selected clips, or all of them', () => {
  const t = timelineWith(['V1', 'a', 0, 4], ['V2', 'b', 0, 4]);
  t.tl.selected.add(t.tl.clips[0].id);
  t.splitAt(1, false);
  assert.deepStrictEqual(t.show(), ['V1 a 0-1', 'V1 a 1-4', 'V2 b 0-4']);
  t.splitAt(2, true);
  assert.deepStrictEqual(t.show(), ['V1 a 0-1', 'V1 a 1-2', 'V1 a 2-4', 'V2 b 0-2', 'V2 b 2-4']);
});

test('deleting leaves a gap, or closes it on that track only', () => {
  const t = timelineWith(['V1', 'a', 0, 2], ['V1', 'b', 2, 4], ['V2', 'c', 2, 4]);
  const [a] = t.tl.clips;
  t.tl.selected.add(a.id);
  t.deleteSelected(false);
  assert.deepStrictEqual(t.show(), ['V1 b 2-4', 'V2 c 2-4']);
  t.undo();
  t.tl.selected.add(a.id);
  t.deleteSelected(true);
  assert.deepStrictEqual(t.show(), ['V1 b 0-2', 'V2 c 2-4']);
});

test('insert pushes every track along; overwrite moves nothing', () => {
  const t = timelineWith(['V1', 'a', 0, 4], ['V2', 'b', 2, 4]);
  t.source.m = video('new', 1);
  t.tl.playhead = 1;
  t.sourceToTimeline(true);
  assert.deepStrictEqual(t.show(), ['V1 a 0-1', 'V1 a 2-5', 'V1 new 1-2', 'V2 b 3-5']);
  t.undo();
  t.tl.playhead = 1;
  t.sourceToTimeline(false);
  assert.deepStrictEqual(t.show(), ['V1 a 0-1', 'V1 a 2-4', 'V1 new 1-2', 'V2 b 2-4']);
});

test('lift leaves a gap where the marks were, extract closes it', () => {
  for (const [close, expected] of [
    [false, ['V1 a 0-1', 'V1 a 3-6']],
    [true, ['V1 a 0-1', 'V1 a 1-4']],
  ]) {
    const t = timelineWith(['V1', 'a', 0, 6]);
    Object.assign(t.tl, { markIn: 1, markOut: 3 });
    t.liftExtract(close);
    assert.deepStrictEqual(t.show(), expected);
    assert.strictEqual(t.tl.markIn, null);
  }
});

test('Q and W trim to the playhead and close the gap', () => {
  const t = timelineWith(['V1', 'a', 0, 4], ['V1', 'b', 4, 6]);
  t.tl.playhead = 1;
  t.rippleTrimToPlayhead(-1);
  assert.deepStrictEqual(t.show(), ['V1 a 0-3', 'V1 b 3-5']);
  t.tl.playhead = 2;
  t.rippleTrimToPlayhead(1);
  assert.deepStrictEqual(t.show(), ['V1 a 0-2', 'V1 b 2-4']);
});

test('a default transition goes on the edit nearest the playhead', () => {
  const t = timelineWith(['V1', 'a', 0, 4], ['V1', 'b', 4, 8]);
  t.tl.playhead = 5;
  t.addTransitions(['video']);
  assert.deepStrictEqual([...t.tl.clips.map((c) => c.tin)], [0, 1]);
  t.tl.playhead = 8;
  t.addTransitions(['video']);
  assert.strictEqual(t.tl.clips[1].tout, 1);
});

test('transitions never get longer than their clips', () => {
  const t = timelineWith(['V1', 'a', 0, 0.5], ['V1', 'b', 0.5, 4]);
  t.tl.clips[1].tin = 3;
  t.timelineChanged();
  assert.strictEqual(t.tl.clips[1].tin, 0.5);
});

test('undo and redo go back and forth through every step', () => {
  const t = timelineWith(['V1', 'a', 0, 4]);
  const steps = [t.show()];
  for (const at of [1, 2, 3]) {
    t.splitAt(at, true);
    steps.push(t.show());
  }
  for (const expected of steps.slice(0, -1).reverse()) {
    t.undo();
    assert.deepStrictEqual(t.show(), expected);
  }
  for (const expected of steps.slice(1)) {
    t.redo();
    assert.deepStrictEqual(t.show(), expected);
  }
});
