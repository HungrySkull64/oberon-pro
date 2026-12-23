'use strict';
// Sound from last to first (src/app/sound/backwards.js), alone and with a clip's speed.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const RATE = 48000;
const SECONDS = 8;
const nothing = () => {};

// An engine player whose sound says where in the media it is, up to `long` seconds. It
// only has something ready every other time it is asked.
const player = (long) => () => {
  let n = 0;
  let turn = false;
  return {
    start: (t) => (n = Math.round(t * RATE)),
    stop: nothing,
    ended: () => n >= long * RATE,
    readAudio(most) {
      turn = !turn;
      const frames = turn ? Math.min(most / 2, 5000, long * RATE - n) : 0;
      const s = new Float32Array(2 * Math.max(0, frames));
      for (let i = 0; i < s.length; i++) s[i] = (n + (i >> 1)) / RATE;
      n += s.length / 2;
      return s;
    },
  };
};

const files = [
  ...['tracks', 'timeline', 'links', 'ramp', 'speed'].map((f) => `timeline/${f}.js`),
  ...['clip-effects', 'transition-span'].map((f) => `fx/${f}.js`),
  ...['song-shape', 'blend-math', 'mixes', 'backwards', 'stretch'].map((f) => `sound/${f}.js`),
  ...['clips', 'recall'].map((f) => `playback/${f}.js`),
];
const page = (long = SECONDS) =>
  load(files, ['tl', 'backwardsSound', 'openSound'], {
    ...{ project: { fps: 30 }, AUDIO_RATE: RATE, EFFECT_BY_TYPE: new Map(), mediaFps: () => 30 },
    makePlayer: player(long),
  });
const song = { kind: 'audio', info: { audio: {}, duration: SECONDS } };

// Everything a player gives, one channel.
function readAll(sound, most = 20000) {
  const out = [];
  for (let i = 0; i < 9000 && !sound.ended(); i++) {
    const s = sound.readAudio(most);
    for (let j = 0; j < s.length; j += 2) out.push(s[j]);
  }
  assert.ok(sound.ended());
  return out;
}

test('every sample comes, last first, across the pieces', () => {
  const sound = page().backwardsSound(song);
  sound.start(0.5);
  const s = readAll(sound);
  assert.strictEqual(s.length, 7.5 * RATE);
  for (let i = 0; i < s.length; i++) assert.ok(Math.abs(s[i] - (7.5 - (i + 1) / RATE)) < 1e-5, `${i}: ${s[i]}`);
});

test('where the media has no sound any more it is silent', () => {
  const sound = page(6).backwardsSound(song);
  sound.start(0);
  const s = readAll(sound);
  assert.deepStrictEqual([s.length, s[0], s[RATE]], [SECONDS * RATE, 0, 0]);
  assert.ok(Math.abs(s[3 * RATE] - 5) < 1e-3);
});

test('a clip that plays backwards is heard at the right moments, also after going back', () => {
  for (const more of [
    {},
    { speed: 2 },
    {
      ramp: [
        { t: 2, v: 0.5 },
        { t: 5, v: 3 },
      ],
    },
  ]) {
    const t = page();
    const c = {
      id: 1,
      m: song,
      track: 'A1',
      start: 1,
      in: 1,
      out: 7,
      effects: [],
      tin: 0,
      tout: 0,
      back: true,
      ...more,
    };
    t.tl.clips = [c];
    const sound = t.openSound(c, 1.2);
    const read = (frames) => {
      const out = [];
      while (out.length < frames) {
        const s = sound.readAudio(4096);
        for (let j = 0; j < s.length; j += 2) out.push(s[j]);
      }
      return out;
    };
    const first = read(RATE);
    const back = sound.mark();
    const heard = read(RATE / 2);
    back();
    assert.deepStrictEqual(read(RATE / 2).slice(0, 9000), heard.slice(0, 9000));
    assert.ok(first[0] < 7 && first[RATE - 1] < first[0] - 0.3, `${first[0]} to ${first[RATE - 1]}`);
    if (!more.speed && !more.ramp) assert.ok(Math.abs(first[RATE - 1] - 5.8) < 0.001);
    if (more.speed) assert.ok(Math.abs(first[RATE - 1] - 4.6) < 0.08, `${first[RATE - 1]}`);
  }
});
