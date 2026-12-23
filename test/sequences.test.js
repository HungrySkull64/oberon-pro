'use strict';
// Several edits in one project, and one placed in another (src/app/sequences/).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const { mixerFiles } = require('./mixer-files');

const RATE = 48000;
const nothing = () => {};

// `makePlayer`: stands in for the engine. A file's sound is its number, all along.
function setUp(slow = () => false) {
  const window = {
    project: { w: 1920, h: 1080, rate: '30/1', fps: 30, volume: 0, mono: false },
    STILL_SECONDS: 5,
    AUDIO_RATE: RATE,
    ...{ WAVE_PER_SECOND: 100, PREROLL: 0.6, preroll: () => 0.6 },
    EFFECT_BY_TYPE: new Map(),
    ...{ renderTimeline: nothing, renderEffects: nothing, programEdited: nothing, useSettings: nothing },
    setStatusHint: nothing,
    dbGain: (db) => 10 ** (db / 20),
    clipGain: () => 1,
    clipEffects: () => [],
    mediaFps: () => 30,
    blendsOf: () => [],
    soundStart: (c, t) => Math.max(t, c.start),
    soundThrough: (player) => player,
    mixedSound(c, from) {
      if (c.m.kind === 'sequence') return Object.assign(w.sequenceSound(c.m), {});
      let left = Math.round((c.m.info.duration - w.mediaTime(c, from)) * RATE);
      return {
        readAudio(most) {
          if (slow()) return new Float32Array(0);
          const n = Math.min(left, most >> 1, 5000);
          left -= n;
          return new Float32Array(2 * n).fill(c.m.level);
        },
        ended: () => left <= 0,
        stop: nothing,
        mark: () => nothing,
      };
    },
  };
  const w = load(
    [
      'timeline/tracks.js',
      'timeline/timeline.js',
      'export/plan.js',
      'sequences/sequences.js',
      'timeline/links.js',
      'timeline/edits.js',
      'fx/transition-span.js',
      'playback/clips.js',
      ...mixerFiles,
      'sequences/sound.js',
    ],
    [
      ...['tl', 'TRACKS', 'sequences', 'stage', 'inSequence', 'putAway', 'bringOn', 'addSequence', 'addClip', 'undo'],
      ...['holds', 'placingTrouble', 'timelineChanged', 'measureSequences', 'filesUsed', 'sequenceTime', 'layersAt'],
      ...['nextSequenceName', 'freeSequenceName', 'usesOf', 'sequenceSound', 'mediaTime', 'srcTime', 'tlDuration'],
    ],
    window,
  );
  const go = (s) => {
    w.putAway();
    w.bringOn(s);
    w.measureSequences();
  };
  return { ...w, project: window.project, go };
}
const file = (name, seconds = 10, level = 0.1) => ({
  ...{ name, path: `/${name}`, kind: 'video', level, peaks: new Float32Array(seconds * 100).fill(level) },
  info: { duration: seconds, video: { width: 1920, height: 1080, fpsNum: 30, fpsDen: 1 }, audio: {} },
});

// Film holds Intro (2 s in), and Intro holds a.mp4 for 4 s.
function nested(slow) {
  const w = setUp(slow);
  const [intro] = w.sequences;
  w.addClip(file('a.mp4'), 'V1', 0, 1, 5);
  const film = w.addSequence('Film');
  w.go(film);
  w.addClip(intro, 'V1', 2, 0, 4);
  return { ...w, intro, film };
}

test('each sequence keeps its own edit, tracks, settings and undo', () => {
  const w = setUp();
  const [one] = w.sequences;
  w.addClip(file('a.mp4'), 'V1', 0, 0, 4);
  const two = w.addSequence(w.nextSequenceName());
  assert.strictEqual(two.name, 'Sequence 2');
  w.go(two);
  assert.deepStrictEqual([w.tl.clips.length, w.tl.undo.length], [0, 0]);
  w.project.h = 3000;
  w.TRACKS[0].mute = true;
  w.go(one);
  assert.deepStrictEqual([w.tl.clips.length, w.tl.undo.length, w.project.h, w.TRACKS[0].mute], [2, 1, 1080, false]);
  w.undo();
  w.go(two);
  assert.deepStrictEqual([w.project.h, w.TRACKS[0].mute, one.work.clips.length], [3000, true, 0]);
});

test('looking inside another sequence puts everything back, also after a mistake', () => {
  const { inSequence, intro, film, ...w } = nested();
  const { clips } = w.tl;
  assert.strictEqual(
    inSequence(intro, () => w.tl.clips[0].m.name),
    'a.mp4',
  );
  assert.throws(() =>
    inSequence(intro, () => {
      throw new Error('no');
    }),
  );
  assert.deepStrictEqual([w.stage.now === film, w.tl.clips === clips], [true, true]);
});

test('a placed sequence is a picture and its sound, as long as what is in it', () => {
  const w = nested();
  assert.deepStrictEqual(plain(w.tl.clips.map((c) => [c.track, c.use, c.out])), [
    ['V1', 'video', 4],
    ['A1', 'audio', 4],
  ]);
  assert.strictEqual(w.intro.peaks.length, 400);
  assert.ok(Math.abs(w.intro.peaks[200] - 0.1) < 1e-6);
  assert.deepStrictEqual(plain(w.filesUsed(w.tl.clips)), ['/a.mp4']);
});

test('a sequence can not end up inside itself', () => {
  const w = nested();
  assert.match(w.placingTrouble(w.film), /inside itself/);
  assert.match(w.placingTrouble(w.addSequence('Bare')) || 'still empty', /empty/);
  w.go(w.intro);
  assert.match(w.placingTrouble(w.film), /already has Sequence 1 in it/);
  // However it got there, by undo or pasting:
  w.tl.clips.push({ ...w.tl.clips[0], id: 99, m: w.film });
  w.timelineChanged();
  assert.ok(w.tl.clips.every((c) => c.m !== w.film));
});

test('undo brings back a deleted sequence along with its clip', () => {
  const w = nested();
  w.go(w.film);
  w.tl.undo.push({ clips: [...w.tl.clips], markers: [], tracks: w.TRACKS, settings: w.project });
  w.tl.clips = [];
  assert.strictEqual(w.usesOf(w.intro).length, 0);
  w.sequences.splice(w.sequences.indexOf(w.intro), 1);
  const next = w.addSequence('New');
  assert.notStrictEqual(next.id, w.intro.id);
  w.undo();
  assert.ok(w.sequences.includes(w.intro));
});

test('one that got shorter shows nothing past its end, and holds its last frame before it', () => {
  const w = nested();
  const [picture] = w.tl.clips;
  assert.ok(w.srcTime(picture, 6.5) < 4, 'held, for a crossfade out');
  w.go(w.intro);
  for (const c of w.tl.clips) c.out = 2;
  w.go(w.film);
  assert.strictEqual(w.srcTime(picture, 5.5), 3.5);
  assert.strictEqual(w.inSequence(w.intro, () => w.layersAt(3.5)).length, 0);
});

test('times fall on the frames of the sequence itself', () => {
  const w = nested();
  w.intro.info.video.fpsNum = 10;
  assert.deepStrictEqual(
    [0, 0.05, 0.1, 0.29999999, 0.35].map((t) => w.sequenceTime(w.intro, t)),
    [...[0, 0, 0.1, 0.3, 0.3]],
  );
});

test('its sound is every clip in it, in place, and waits for slow files', () => {
  let asked = 0;
  const w = nested(() => asked++ % 3 === 0);
  w.go(w.intro);
  w.addClip(file('b.mp4', 10, 0.25), 'V2', 3, 0, 3); // from 3 s to 6 s
  w.go(w.film);
  const player = w.sequenceSound(w.intro);
  player.start(1);
  const all = [];
  for (let i = 0; i < 5000 && !player.ended(); i++) all.push(...player.read(RATE / 4));
  assert.ok(player.ended());
  assert.strictEqual(all.length, 2 * 5 * RATE, 'from 1 s to its end at 6 s');
  const at = (t) => +all[2 * Math.round((t - 1) * RATE)].toFixed(3);
  assert.deepStrictEqual([1, 2.9, 3.5, 4.5, 5.9].map(at), [0.1, 0.1, 0.35, 0.25, 0.25]);
  assert.strictEqual(w.stage.now, w.film);
});
