'use strict';
// The sound of a sequence placed in another, and of one played by itself (src/app/mixer/plan.js,
// src/app/sequences/sound.js).
const test = require('node:test');
const assert = require('node:assert');
const { RATE, scripts, soundOf, hear, pause } = require('./edit-sound');
const { load } = require('./window-script');

const nothing = () => {};
const around = () => ({
  ...{ AUDIO_RATE: RATE, WAVE_PER_SECOND: 100, STILL_SECONDS: 5, PREROLL: 0.6, preroll: () => 0.6 },
  project: { w: 1920, h: 1080, rate: '30/1', fps: 30, volume: 0, mono: false },
  ...{ mediaFps: () => 30, renderTimeline: nothing, renderEffects: nothing, programEdited: nothing },
  ...{ useSettings: nothing, setStatusHint: nothing, performance },
});
// Sound that is as loud as `level` all along.
const level = (x) => ({
  ...{ ...soundOf(10, () => x), name: `${x}`, kind: 'video', peaks: new Float32Array(1000).fill(x) },
  info: { duration: 10, video: { width: 1920, height: 1080, fpsNum: 30, fpsDen: 1 }, audio: {} },
});

// Film holds Intro from 2 s on. Intro holds one file for 4 s, and another from 3 s to 6 s.
function nested() {
  const w = load(
    [...scripts, 'export/plan.js', 'sequences/sequences.js', 'sequences/sound.js'],
    [
      'tl',
      'sequences',
      'putAway',
      'bringOn',
      'addSequence',
      'addClip',
      'measureSequences',
      'sequenceSound',
      'mixedEdit',
    ],
    around(),
  );
  const go = (s) => {
    w.putAway();
    w.bringOn(s);
    w.measureSequences();
  };
  const [intro] = w.sequences;
  w.addClip(level(0.1), 'V1', 0, 1, 5);
  w.addClip(level(0.25), 'V2', 3, 0, 3);
  const film = w.addSequence('Film');
  go(film);
  w.addClip(intro, 'V1', 2, 0, 6);
  return { ...w, intro };
}
const at = (s, t) => +s[2 * Math.round(t * RATE)].toFixed(3);

test('by itself it is every clip in it, in place, up to its end', async () => {
  const w = nested();
  const player = w.sequenceSound(w.intro);
  player.start(1);
  const all = [];
  while (!player.ended()) {
    const s = player.read(RATE / 4);
    if (s.length) all.push(...s);
    else await pause();
  }
  assert.strictEqual(all.length, 2 * 5 * RATE, 'from 1 s to its end at 6 s');
  assert.deepStrictEqual(
    [0, 1.9, 2.5, 3.5, 4.9].map((t) => at(all, t)),
    [0.1, 0.1, 0.35, 0.25, 0.25],
  );
});

test('in another it is heard where it was put, at any speed and backwards', async () => {
  const w = nested();
  const heard = async (times) => {
    const s = await hear(w.mixedEdit(0), 8.5);
    return times.map((t) => at(s, t));
  };
  assert.deepStrictEqual(await heard([1.9, 2.1, 5.5, 6.5, 8.1]), [0, 0.1, 0.35, 0.25, 0]);
  const sound = w.tl.clips.find((c) => c.use === 'audio');
  sound.speed = 2;
  assert.deepStrictEqual(await heard([1.9, 2.1, 3.75, 4.5, 5.1]), [0, 0.1, 0.35, 0.25, 0]);
  Object.assign(sound, { speed: 1, back: true });
  assert.deepStrictEqual(await heard([1.9, 2.1, 4.5, 6.5, 8.1]), [0, 0.25, 0.35, 0.1, 0]);
});
