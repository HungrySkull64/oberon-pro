'use strict';
// Checks Touch up on several clips at once: what each layer is taken for, how they are
// lined up, whose camera shows, and that they stay in step on the timeline.
const test = require('node:test');
const assert = require('node:assert');
const { engine } = require('../src/main/engine');
const { load, plain } = require('./window-script');

const near = (a, b, why, by = 0.06) => assert.ok(Math.abs(a - b) < by, `${why || ''} ${a}, not ${b}`);
const nothing = () => {};
const RATE = 100;
const SECONDS = 60;

const effect = (type, kind, key, v, min, max) => [type, { type, kind, params: [{ key, type: 'number', v, min, max }] }];
const EFFECT_BY_TYPE = new Map([
  effect('backdrop', 'video', 'size', 87, 0, 500),
  effect('opacity', 'video', 'amount', 100, 0, 100),
  effect('volume', 'audio', 'level', 0, -60, 15),
  effect('rescue', 'audio', 'noise', 18, 0, 100),
]);
const page = () =>
  load(
    [
      ...['timeline/tracks.js', 'timeline/timeline.js', 'timeline/links.js', 'timeline/edits.js'],
      ...[
        'fx/params.js',
        'fx/keys.js',
        'fx/clip-effects.js',
        'fx/clip-pair.js',
        'sound/volume-line.js',
        'sound/part-edits.js',
      ],
      ...['touchup/slips.js', 'touchup/plan.js', 'touchup/apply.js', 'touchup/stack.js'],
      ...['touchup/shots.js', 'touchup/stack-apply.js'],
    ],
    [
      ...['tl', 'addClip', 'clipEnd', 'makeEffect', 'readLayers', 'isPodcast', 'planTogether'],
      ...['quietTimes', 'deadAir', 'cameraShots', 'shownTimes', 'touchUpStack'],
    ],
    {
      ...{ project: { fps: 30 }, STILL_SECONDS: 5, EFFECT_BY_TYPE },
      ...{ renderTimeline: nothing, programEdited: nothing, checkPlaced: nothing },
      ...{ renderEffects: nothing, setStatusHint: nothing },
      effectParam: (type, key) => EFFECT_BY_TYPE.get(type).params.find((p) => p.key === key),
    },
  );

// The same row of numbers from 0 to 1 every time.
function numbers(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// Three people taking turns: [who, from, to, what is said].
const TALK = [
  [0, 3, 12, 'hello and welcome to the show today'],
  [1, 13, 20, 'thank you for having me here again'],
  [0, 21, 30, 'so how did you first get into it'],
  [2, 36, 46, 'my family had an old house near here'],
  [1, 47, 56, 'yes and the kitchen was always so warm'],
];
// How loud each moment is, as spoken: syllables of uneven length and loudness.
const SPOKEN = TALK.map(([, from, to], n) => {
  const next = numbers(n + 7);
  const out = new Float32Array(SECONDS * RATE);
  for (let i = from * RATE; i < to * RATE;) {
    const loud = 0.25 + 0.5 * next();
    for (const end = i + 8 + Math.floor(next() * 14); i < end && i < to * RATE; i++) out[i] = loud;
    i += 3 + Math.floor(next() * 12);
  }
  return out;
});

// One microphone: its own person clearly, the others more softly. It starts `late`.
function layer(own, { late = 0, leak = 0.12, all = false, ...more } = {}) {
  const room = numbers(own + 90);
  const peaks = Float32Array.from({ length: (SECONDS + 10) * RATE }, (_, i) => 0.002 + 0.002 * room());
  const words = [];
  TALK.forEach(([who, from, to, text], n) => {
    const heard = all ? 0.4 : who === own ? 1 : leak;
    SPOKEN[n].forEach((p, i) => (peaks[i + late * RATE] = Math.max(peaks[i + late * RATE], p * heard)));
    const said = text.split(' ');
    const each = (to - from) / said.length;
    if (heard > 0.2)
      said.forEach((w, i) => words.push({ text: w, from: late + from + i * each, to: late + from + (i + 0.8) * each }));
  });
  return { peaks, words, from: 0, to: SECONDS + 10, track: `A${own + 1}`, ...more };
}
const music = () => {
  const next = numbers(5);
  const peaks = Float32Array.from({ length: (SECONDS + 10) * RATE }, () => 0.1 + 0.05 * next());
  return { peaks, words: [], from: 0, to: SECONDS + 10, track: 'A9' };
};
const sorted = (w, layers) => {
  w.readLayers(layers, RATE);
  return layers;
};
const HOW = { ends: true, slips: true, pause: 1.5 };

test('each layer is taken for what it is', () => {
  const w = page();
  const room = layer(5, { all: true, pictured: true });
  const layers = sorted(w, [layer(0), layer(1), layer(2), room, music()]);
  assert.deepStrictEqual(
    layers.map((l) => l.role),
    ['talk', 'talk', 'talk', 'copy', 'music'],
  );
  assert.ok(w.isPodcast(layers));
  assert.ok(!w.isPodcast(sorted(w, [layer(0), music()])), 'one voice over music is no podcast');
});

test('everyone talks when they do, not when their microphone hears another', () => {
  const w = page();
  const layers = sorted(w, [layer(0), layer(1), layer(2)]);
  layers.forEach((l, own) => {
    const wanted = TALK.filter(([who]) => who === own);
    assert.strictEqual(l.turns.length, wanted.length);
    l.turns.forEach(([a, b], i) => {
      near(a, wanted[i][1], 'starts', 0.3);
      near(b, wanted[i][2], 'ends', 0.3);
    });
  });
  const quiet = w.quietTimes(layers[2]);
  assert.strictEqual(quiet.length, 2);
  assert.ok(quiet[0][1] < 36 && quiet[1][0] > 45.5, 'it is open a little before and after');
});

test('a pause is only one when nobody talks', () => {
  const w = page();
  const layers = [layer(0), layer(1), layer(2)];
  const { heard } = w.readLayers(layers, RATE);
  const cuts = plain(w.planTogether(layers, heard, RATE, HOW));
  assert.deepStrictEqual(
    cuts.map((c) => c.kind),
    ['start', 'pause', 'end'],
  );
  assert.ok(cuts[1].from >= 30 && cuts[1].to <= 36);
});

// What the window asks the engine (stack-scan.js).
const stepsFor = (layers) => engine.lineUp(sorted(page(), layers), RATE);

test('recordings that started at different times are lined up', async () => {
  const steps = await stepsFor([layer(0), layer(1, { late: 1.24 }), layer(2, { late: 4 })]);
  const [a, b, c] = steps.map((s) => s.by);
  near(a - b, 1.24, 'the second', 0.02);
  near(a - c, 4, 'the third', 0.02);
  assert.ok(steps.every((s) => s.sure));
  assert.deepStrictEqual(
    steps.map((s) => s.beside),
    [undefined, 0, 0],
  );
});

test('recordings with nothing in common stay where they are', async () => {
  const steps = await stepsFor([layer(0, { leak: 0 }), layer(1, { leak: 0 })]);
  assert.deepStrictEqual(
    steps.map((s) => s.by),
    [0, 0],
  );
  assert.ok(!steps[1].sure);
});

test('sound itself says the last of it', async () => {
  const next = numbers(3);
  const rate = 8000;
  const noise = Float32Array.from({ length: rate * 3 }, () => next() - 0.5);
  const smooth = noise.map((_, i) => (noise[i] + noise[i - 1] + noise[i - 2] + noise[i - 3] + noise[i - 4]) / 5 || 0);
  const both = (from) => Float32Array.from({ length: rate * 4 }, (_, i) => smooth[from + (i >> 1)]);
  near(await engine.stepInSound(both(100), both(180), rate, 0.03), 0.01, 'the step', 0.001);
});

test('the picture goes to whoever talks, but not for a "yes"', () => {
  const w = page();
  const talks = (...turns) => ({ turns });
  const [a, b, c] = [talks([2, 10], [11.5, 20]), talks([10.5, 11.2], [20.5, 28]), talks([27, 40])];
  const shots = w.cameraShots([a, b, c]);
  assert.deepStrictEqual(plain(shots.map((s) => [a, b, c].indexOf(s.layer))), [0, 1, 2]);
  near(shots[1].at, 20.35);
  near(shots[2].at, 27.85, 'talking over someone waits');
  assert.deepStrictEqual(plain(w.shownTimes(b, [b, c, a], shots)), [
    { at: 0, shown: false },
    { at: shots[1].at, shown: true },
    { at: shots[2].at, shown: false },
  ]);
  assert.strictEqual(w.shownTimes(a, [b, c, a], shots).length, 0, 'the one at the bottom is always there');
});

// Three microphones of 60 s on A1 to A3, and something after the last.
function stacked(w) {
  const at = { A1: 0, A2: 0, A3: 0, later: 60 };
  return Object.entries(at).map(([name, start]) => {
    const m = { name, kind: 'audio', info: { duration: 60, audio: {} } };
    return w.addClip(m, name === 'later' ? 'A3' : name, start);
  });
}

test('the cuts go through every layer at once, and they stay in step', () => {
  const w = page();
  const [after, ...clips] = stacked(w).reverse();
  const layers = clips.reverse().map((sound, i) => ({
    ...{ sound, picture: null, role: 'talk', by: i === 1 ? 1.24 : 0, voice: w.makeEffect('rescue') },
    ...{ from: i === 1 ? 1.24 : 0, to: 60, turns: [[5 + i * 10, 15 + i * 10]] },
  }));
  const stack = { layers, base: 0, podcast: true, pictures: [], shots: [] };
  const cuts = [
    { from: 0, to: 3 },
    { from: 20, to: 25 },
  ];
  const look = { lineUp: true, voice: true, quiet: true, fade: true };
  const [from, to] = w.touchUpStack(stack, cuts, look);
  near(from, 0);
  near(to, 53.24, 'the end');
  const on = (track) => w.tl.clips.filter((c) => c.track === track && c !== after);
  for (const track of ['A1', 'A2', 'A3']) {
    const pieces = on(track).sort((a, b) => a.start - b.start);
    assert.strictEqual(pieces.length, 2, track);
    near(pieces[1].start, 17, `${track} is cut at the same time`, 0.001);
    const late = track === 'A2' ? 1.24 : 0;
    near(pieces[0].in, 3 - late, `${track} starts at the same moment`, 0.001);
    near(pieces[1].in, 25 - late, `${track} goes on at the same moment`, 0.001);
    assert.deepStrictEqual(plain(pieces[0].effects.map((e) => e.type)).sort(), ['rescue', 'volume']);
  }
  near(after.start, to, 'what follows moves along');
});

test('dead air is what is left when nobody on that microphone talks', () => {
  const w = page();
  const layers = sorted(w, [layer(0), layer(1), layer(2)]);
  const [ann, ben, cam] = layers.map((l) => plain(w.deadAir(l, layers)));
  assert.strictEqual(ann.length, 3, 'before, between and after');
  near(ann[1][0], 12.6, 'the first turn keeps a little after it', 0.3);
  near(ann[1][1], 20.65, 'and the next a little before it', 0.3);
  near(ben.at(-1)[0], 57.2, 'the last one to talk keeps the end', 0.3);
  assert.strictEqual(cam.length, 2);
  const short = { role: 'talk', from: 0, to: 20, turns: [[0, 5], [7, 20]] }; // prettier-ignore
  assert.deepStrictEqual(plain(w.deadAir(short, [short])), [], 'a breath leaves no hole');
  const silent = { role: 'talk', from: 0, to: 20, turns: [] };
  assert.deepStrictEqual(plain(w.deadAir(silent, [silent, short])), [], 'nothing known, nothing taken');
});

test('clearing dead air leaves the talk where it was, picture and sound together', () => {
  const w = page();
  const clips = stacked(w);
  const film = { name: 'cam', kind: 'video', info: { duration: 60, audio: {}, video: {} } };
  const picture = w.addClip(film, 'V1', 100);
  const own = w.tl.clips.find((c) => c.link === picture.link && c !== picture);
  Object.assign(picture, { start: 0 });
  Object.assign(own, { start: 0, track: 'A3' });
  w.tl.clips = w.tl.clips.filter((c) => c.m === film || clips.indexOf(c) < 2);
  const turns = [[[5, 15]], [[30, 40]], [[17, 28], [45, 50]]]; // prettier-ignore
  const layers = [clips[0], clips[1], own].map((sound, i) => ({
    ...{ sound, picture: i === 2 ? picture : null, role: 'talk', by: 0, voice: null },
    ...{ from: 0, to: 60, turns: turns[i] },
  }));
  const stack = { layers, base: 0, podcast: true, pictures: [], shots: [] };
  w.touchUpStack(stack, [{ from: 20, to: 22 }], { quiet: true, air: true });
  const on = (track) => w.tl.clips.filter((c) => c.track === track).sort((a, b) => a.start - b.start);
  const lies = (c, start, end, from) => {
    near(c.start, start, 'starts');
    near(w.clipEnd(c), end, 'ends');
    near(c.in, from, 'plays from');
  };
  assert.deepStrictEqual(
    ['A1', 'A2', 'A3'].map((t) => on(t).length),
    [1, 1, 3],
  );
  lies(on('A1')[0], 4.65, 15.6, 4.65);
  lies(on('A2')[0], 27.65, 38.6, 29.65); // moved only by the cut
  lies(on('A3')[1], 20, 26.6, 22);
  for (const s of on('A3'))
    assert.ok(
      w.tl.clips.some((c) => c.track === 'V1' && c.start === s.start && c.in === s.in),
      'its picture is cut there too',
    );
  near(
    on('V1').reduce((sum, c) => sum + c.out - c.in, 0),
    58,
    'no picture is lost',
    0.01,
  );
});
