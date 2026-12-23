'use strict';
// Where transitions lie, how they run and how they are changed
// (src/app/fx/transition-span.js), without the window.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const nothing = () => {};

// Two clips of 4 s that touch at 4 s, with their sound linked below them.
function twoClips() {
  const window = {
    project: { fps: 25 },
    DEFAULT_TRANSITION: 1,
    TRANSITION_BY_TYPE: new Map([['wipe', { name: 'Wipe' }]]),
    renderTimeline: nothing,
    renderEffects: nothing,
    programEdited: nothing,
    checkPlaced: nothing,
    useSettings: nothing,
  };
  const names = [
    ...['tl', 'undo', 'deleteSelected', 'setTransition', 'transitionHolder', 'transitionSpan', 'transitionProgress'],
    ...[
      'stretchTransition',
      'slideTransition',
      'pickTransition',
      'pickedTransitions',
      'transitionName',
      'PACES',
      'paced',
    ],
    ...['transitionMix', 'visibleFrom', 'visibleTo'],
  ];
  const files = ['tracks', 'timeline', 'links', 'edits'].map((f) => `timeline/${f}.js`);
  const sound = ['sound/mixes.js', 'sound/sound-transitions.js'];
  const t = load(
    [...files, 'fx/transition-settings.js', 'fx/transition-span.js', ...sound, 'playback/clips.js'],
    names,
    window,
  );
  const clip = (id, track, start, link) => {
    const m = { name: `${id}`, kind: 'video', info: { duration: 20, audio: {} } };
    return { id, m, track, start, in: 5, out: 9, effects: [], tin: 0, tout: 0, link };
  };
  t.tl.clips = [clip(1, 'V1', 0, 1), clip(2, 'V1', 4, 2), clip(3, 'A1', 0, 1), clip(4, 'A1', 4, 2)];
  return t;
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} should be ${b}`);

test('a transition between two clips belongs to the later one, half on each side', () => {
  const t = twoClips();
  const [a, b] = t.tl.clips;
  t.setTransition(a, 'tout', 'wipe');
  assert.deepStrictEqual([a.tout, b.tin, b.tinKind], [0, 1, 'wipe']);
  const { from, to } = t.transitionSpan({ clip: b, side: 'tin' });
  assert.deepStrictEqual([from, to], [3.5, 4.5]);
});

test('dragging an edge changes the length evenly, or on one side only', () => {
  const t = twoClips();
  const b = t.tl.clips[1];
  const holder = { clip: b, side: 'tin' };
  t.setTransition(b, 'tin', 'wipe');
  t.stretchTransition(holder, 'to', 5, false);
  near(b.tin, 2);
  near(t.transitionSpan(holder).from, 3);
  t.stretchTransition(holder, 'from', 3.5, true);
  near(b.tin, 1.5);
  near(t.transitionSpan(holder).from, 3.5);
  near(t.transitionSpan(holder).to, 5);
  t.stretchTransition(holder, 'to', 60, false);
  near(b.tin, 4); // no longer than its clips
  t.stretchTransition(holder, 'to', -5, false);
  near(b.tin, 1 / 25); // never quite gone
});

test('sliding moves it over the cut but never away from it', () => {
  const t = twoClips();
  const b = t.tl.clips[1];
  const holder = { clip: b, side: 'tin' };
  t.setTransition(b, 'tin', 'wipe');
  t.slideTransition(holder, 0);
  near(t.transitionSpan(holder).to, 4);
  assert.deepStrictEqual([t.visibleFrom(b), t.visibleTo(t.tl.clips[0])], [3, 4]);
  t.slideTransition(holder, 9);
  near(t.transitionSpan(holder).from, 4);
  assert.deepStrictEqual([t.visibleFrom(b), t.visibleTo(t.tl.clips[0])], [4, 5]);
});

test('every pace starts at 0, ends at 1 and never goes back', () => {
  const t = twoClips();
  for (const [pace] of t.PACES) {
    assert.deepStrictEqual([t.paced(pace, -1), t.paced(pace, 0), t.paced(pace, 1), t.paced(pace, 2)], [0, 0, 1, 1]);
    for (let x = 0; x < 1; x += 0.05) assert.ok(t.paced(pace, x + 0.05) > t.paced(pace, x), pace);
  }
});

test('a crossfade keeps the same loudness at any place and pace', () => {
  const t = twoClips();
  const [, , a, b] = t.tl.clips;
  t.setTransition(b, 'tin', 'dissolve');
  for (const [pace] of t.PACES)
    for (const at of [0, 30, 100]) {
      Object.assign(b, { tinPace: pace, tinAt: at });
      for (let x = 3; x <= 5; x += 0.1) {
        if (x < t.visibleFrom(b) || x > t.visibleTo(a)) continue;
        near(t.transitionMix(a, x) ** 2 + t.transitionMix(b, x) ** 2, 1);
      }
    }
});

test('picking one takes the linked half along, and Delete removes both', () => {
  const t = twoClips();
  const [a, b, , d] = t.tl.clips;
  t.setTransition(b, 'tin', 'wipe');
  t.setTransition(d, 'tin', 'dissolve');
  t.pickTransition({ clip: b, side: 'tin' }, true);
  assert.deepStrictEqual([...t.pickedTransitions()].map(t.transitionName), ['Wipe']);
  t.pickTransition({ clip: b, side: 'tin' }, false);
  assert.deepStrictEqual([...t.pickedTransitions()].map(t.transitionName), ['Wipe', 'Crossfade']);
  t.deleteSelected(false);
  assert.deepStrictEqual([b.tin, d.tin, t.tl.clips.length], [0, 0, 4]);
  t.undo();
  assert.strictEqual(t.pickedTransitions().length, 0);
  t.pickTransition({ clip: t.tl.clips[1], side: 'tin' }, false);
  t.tl.selected.add(a.id);
  assert.strictEqual(t.pickedTransitions().length, 0, 'picking a clip lets go of it');
});
