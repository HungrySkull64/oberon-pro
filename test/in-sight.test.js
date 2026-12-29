'use strict';
// Which clips the timeline draws (src/app/timeline/in-sight.js), and finding the clips near a
// moment and beside one another without searching them all: the same ones as by searching.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const FILES = [
  ...['timeline/tracks.js', 'timeline/timeline.js', 'timeline/in-sight.js', 'timeline/ramp.js', 'timeline/speed.js'],
  ...['fx/transition-settings.js', 'fx/transition-span.js', 'playback/clips.js'],
];
const NAMES = [
  ...['tl', 'TRACKS', 'stretchToDraw', 'coversView', 'isInStretch', 'clipSpan', 'layersAt', 'clipsNear'],
  ...['visibleFrom', 'visibleTo', 'withNeighbours', 'prevAdjacent', 'nextAdjacent'],
];
const m = { kind: 'video', info: { duration: 100, video: {} } };
const opened = () => load(FILES, NAMES, { project: { fps: 30 }, pictureTransitions: () => [], dissolveAlpha: () => 1 });

test('the clips in sight are drawn, with a screen more on each side', () => {
  const w = opened();
  w.tl.zoom = 10;
  const stretch = w.stretchToDraw(5000, 1000);
  assert.deepStrictEqual(plain(stretch), [4000, 7000]);
  const drawn = (start, length) => w.isInStretch({ start, in: 0, out: length }, stretch);
  assert.ok(drawn(0, 2000), 'one that reaches over all of it');
  assert.ok(drawn(390, 10) && drawn(700, 10), 'at its edges');
  assert.ok(!drawn(380, 10) && !drawn(701, 10), 'beyond them');
  assert.ok(w.coversView(stretch, 4000, 1000) && w.coversView(stretch, 6000, 1000));
  assert.ok(!w.coversView(stretch, 3999, 1000) && !w.coversView(stretch, 6001, 1000));
  assert.ok(!w.coversView(stretch, 5000, 2001), 'the window got wider');
});

test('a clip is never too short to see', () => {
  const w = opened();
  w.tl.zoom = 0.01;
  assert.strictEqual(w.clipSpan({ start: 0, in: 0, out: 1 }).width, 2);
});

// Numbers that look random, and are the same every time.
function numbers(seed) {
  let n = seed;
  return () => {
    n = (n * 16807) % 2147483647;
    return n / 2147483647;
  };
}

// Clips one after another on three tracks, some with a gap, most with transitions.
function manyClips(w, seed) {
  const next = numbers(seed);
  w.tl.clips = [];
  for (const track of ['V1', 'V2', 'A1']) {
    let at = 0;
    for (let i = 0; i < 40; i++) {
      const length = 0.2 + Math.round(next() * 90) / 30;
      const c = { id: w.tl.clips.length + 1, m, track, start: at, in: 1, out: 1 + length, effects: [] };
      c.tin = next() < 0.6 ? next() * length : 0;
      c.tout = next() < 0.3 ? next() * length : 0;
      if (next() < 0.5) c.tinAt = Math.round(next() * 100);
      w.tl.clips.push(c);
      at += length + (next() < 0.3 ? Math.round(next() * 60) / 30 : next() * 4e-7);
    }
  }
  w.tl.clips.sort((a, b) => numbers(a.id)() - numbers(b.id)());
}

test('what shows at a moment is what searching every clip finds', () => {
  const w = opened();
  if (!w.TRACKS.some((t) => t.id === 'V2')) w.TRACKS.unshift({ id: 'V2', kind: 'video', h: 50 });
  for (const seed of [1, 22, 333]) {
    manyClips(w, seed);
    for (let t = 0; t < 70; t += 0.37) {
      const shows = (c) => c.track[0] === 'V' && w.visibleFrom(c) <= t + 1e-9 && w.visibleTo(c) > t + 1e-9;
      const ids = (clips) => plain(clips.map((c) => c.id)).sort((a, b) => a - b);
      assert.deepStrictEqual(ids(w.layersAt(t).map((l) => l.clip)), ids(w.tl.clips.filter(shows)), `at ${t}`);
      const heard = (c) => w.visibleFrom(c) < t + 1 && w.visibleTo(c) > t;
      const near = new Set(w.clipsNear(t, t + 1));
      assert.ok(w.tl.clips.filter(heard).every((c) => near.has(c)));
    }
  }
});

test('neighbours looked up are those found by searching', () => {
  const w = opened();
  manyClips(w, 7);
  const both = () => w.tl.clips.map((c) => [w.prevAdjacent(c)?.id, w.nextAdjacent(c)?.id]);
  const searched = plain(both());
  assert.ok(searched.flat().filter(Boolean).length > 50);
  assert.deepStrictEqual(plain(w.withNeighbours(both)), searched);
  const other = [{ id: 1, m, track: 'V1', start: 0, in: 0, out: 1 }];
  w.withNeighbours(() => {
    w.tl.clips = [...other, { ...other[0], id: 2, start: 1 }];
    assert.strictEqual(w.nextAdjacent(w.tl.clips[0]).id, 2, 'another edit put on stage meanwhile');
  });
});
