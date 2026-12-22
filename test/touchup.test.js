'use strict';
// Checks what Touch up finds, and what it leaves on the timeline.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.06, `${why || ''} ${a}, not ${b}`);
const nothing = () => {};
const params = (list) => list.map(([key, v]) => ({ key, type: 'number', v, min: 0, max: 500 }));
const EFFECT_BY_TYPE = new Map([
  ['backdrop', { type: 'backdrop', kind: 'video', params: params([['size', 87]]) }],
  ['limiter', { type: 'limiter', kind: 'audio', params: params([['boost', 8]]) }],
]);
const page = () =>
  load(
    [
      'timeline/tracks.js',
      'timeline/timeline.js',
      'timeline/links.js',
      'timeline/edits.js',
      'fx/params.js',
      'fx/clip-effects.js',
      'fx/clip-pair.js',
      'sound/part-edits.js',
      'touchup/slips.js',
      'touchup/plan.js',
      'touchup/apply.js',
    ],
    ['tl', 'addClip', 'findSlips', 'planCuts', 'cutSeconds', 'voiceBoost', 'framing', 'touchUpClip', 'clipEnd'],
    {
      project: { fps: 30 },
      STILL_SECONDS: 5,
      EFFECT_BY_TYPE,
      renderTimeline: nothing,
      programEdited: nothing,
      renderEffects: nothing,
      setStatusHint: nothing,
    },
  );

// Words a third of a second apart, from `at`. "|" waits a second.
function say(text, at = 0) {
  const words = [];
  for (const w of text.split(' ')) {
    if (w !== '|') words.push({ text: w, from: at, to: at + 0.25 });
    at += w === '|' ? 1 : 0.33;
  }
  return words;
}
// How loud those words are, a hundred times a second, over a quiet room.
function peaksOf(words, seconds) {
  return Array.from({ length: seconds * 100 }, (_, i) =>
    words.some((w) => i / 100 >= w.from - 0.03 && i / 100 < w.to + 0.03) ? 0.2 : 0.002,
  );
}
const slipsIn = (text) => plain(page().findSlips(say(text))).map((s) => [s.kind, s.sure, s.text]);

test('slips are found, and wording that is meant is left alone', () => {
  assert.deepStrictEqual(slipsIn('so um we start here'), [['um', true, 'um']]);
  assert.deepStrictEqual(slipsIn('we look at the the data'), [['again', true, 'the']]);
  assert.deepStrictEqual(slipsIn('this is very very good'), []);
  assert.deepStrictEqual(slipsIn('first we need to first we need to read'), [['again', true, 'first we need to']]);
  assert.deepStrictEqual(slipsIn('then we group the coats, sorry. Then we group the codes'), [
    ['again', true, 'then we group the coats, sorry.'],
  ]);
  assert.deepStrictEqual(slipsIn('we need to look at the. We need to look at the text'), [
    ['again', true, 'we need to look at the.'],
  ]);
  assert.deepStrictEqual(slipsIn('I am from Chicago. I am from Chicago also'), [
    ['again', false, 'I am from Chicago.'],
  ]);
  assert.deepStrictEqual(slipsIn('ask what your country can do. Ask what you can do'), []);
});

test('three tries at a sentence leave only the last', () => {
  const words = say('the first step | the first step is | the first step is to read');
  const peaks = peaksOf(words, 8);
  const cuts = page().planCuts({ peaks, perSecond: 100, words, range: [0, 8], how: { slips: true } });
  const left = words[7].from - page().cutSeconds(cuts);
  assert.ok(left >= 0 && left < 0.15, `cut to just before the last try, not ${left} s from it`);
});

test('loose ends and long pauses go, with a little left', () => {
  const words = say('hello and welcome | | | to the class', 3);
  const how = { ends: true, pause: 1.5, slips: true };
  const cuts = page().planCuts({ peaks: peaksOf(words, 15), perSecond: 100, words, range: [0, 15], how });
  assert.deepStrictEqual(
    plain(cuts).map((c) => c.kind),
    ['start', 'pause', 'end'],
  );
  near(cuts[0].to, 3 - 0.35 - 0.03);
  near(cuts[1].length - (cuts[1].to - cuts[1].from), 0.5, 'left of the pause');
  near(cuts[2].from, words[words.length - 1].to + 1.2);
});

test('a clip that is silent, or all talk, is left whole', () => {
  const how = { ends: true, pause: 1.5, slips: true };
  const silent = Array(500).fill(0);
  assert.strictEqual(page().planCuts({ peaks: silent, perSecond: 100, words: [], range: [0, 5], how }).length, 0);
  assert.strictEqual(page().voiceBoost(silent, 100, 0, 5), 0);
});

test('only pictures that are small or another shape are framed', () => {
  const { framing } = page();
  const wide = { w: 1920, h: 1080 };
  assert.strictEqual(framing({ width: 1920, height: 1080 }, wide), null);
  assert.deepStrictEqual(plain(framing({ width: 640, height: 360 }, wide)), { size: 87, zoom: 108 });
  const tall = framing({ width: 1920, height: 1080 }, { w: 1080, h: 1920 });
  assert.strictEqual(tall.size, 100);
  assert.ok(tall.zoom > 316, 'the backdrop reaches the top and bottom');
});

test('the result is ordinary linked clips, in step, with what follows moved up', () => {
  const t = page();
  const m = { name: 'talk.mp4', kind: 'video', info: { video: {}, audio: {}, duration: 20 } };
  const c = t.addClip(m, 'V1', 2);
  t.addClip(m, 'V1', 22);
  const cuts = [
    { from: 0, to: 3 },
    { from: 8, to: 10 },
    { from: 18, to: 20 },
  ];
  const [from, to] = t.touchUpClip(c, cuts, { frame: { size: 87 }, boost: 6, fade: true });
  assert.deepStrictEqual([from, Math.round(to * 1000)], [2, 15000]);
  for (const [track, effect] of [
    ['V1', 'backdrop'],
    ['A1', 'limiter'],
  ]) {
    const clips = t.tl.clips.filter((x) => x.track === track).sort((a, b) => a.start - b.start);
    assert.deepStrictEqual(plain(clips.map((x) => Math.round(x.start))), [2, 7, 15]);
    assert.deepStrictEqual(plain(clips.map((x) => Math.round(x.in))), [3, 10, 0]);
    assert.deepStrictEqual(plain(clips.map((x) => x.effects.map((e) => e.type))), [[effect], [effect], []]);
  }
});
