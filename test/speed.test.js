'use strict';
// Clips that play faster or slower (src/app/timeline/speed.js), and that edits,
// sound and blends keep to it.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const RATE = 48000;
const files = [
  ...['tracks', 'timeline', 'links', 'ramp', 'speed', 'edits'].map((f) => `timeline/${f}.js`),
  ...['clip-effects', 'transition-span'].map((f) => `fx/${f}.js`),
  ...['song-shape', 'blend-math', 'mixes', 'stretch'].map((f) => `sound/${f}.js`),
  'playback/clips.js',
  'playback/recall.js',
];
const names = [
  ...['tl', 'changeSpeed', 'clipLen', 'clipEnd', 'mediaTime', 'timeOfMedia', 'splitClip', 'clearRange'],
  ...['speedAlong', 'speedAt', 'openSound', 'soundTime', 'srcTime'],
];
const nothing = () => {};
const page = (makePlayer) =>
  load(files, names, {
    project: { fps: 30 },
    AUDIO_RATE: RATE,
    EFFECT_BY_TYPE: new Map(),
    mediaFps: () => 30,
    renderTimeline: nothing,
    renderEffects: nothing,
    programEdited: nothing,
    checkPlaced: nothing,
    makePlayer,
  });

const near = (a, b, off = 1e-6) => assert.ok(Math.abs(a - b) < off, `${a} should be ${b}`);
const film = (seconds = 20) => ({ kind: 'video', info: { audio: {}, video: {}, duration: seconds } });
const clip = (id, track, start, from, to, more) => ({
  ...{ id, m: film(), track, start, in: from, out: to, effects: [], tin: 0, tout: 0, ...more },
});

test('twice as fast is half as long, with the same start and end', () => {
  const t = page();
  const c = clip(1, 'V1', 2, 4, 10);
  t.tl.clips = [c];
  t.changeSpeed([c], { speed: 2 });
  assert.deepStrictEqual([c.speed, c.in, c.out], [2, 4, 10]);
  near(t.clipEnd(c), 5);
  near(t.mediaTime(c, 3), 6);
  near(t.timeOfMedia(c, 6), 3);
  near(t.srcTime(c, 4), 8);
  t.changeSpeed([c], { speed: 1 });
  assert.ok(!('speed' in c));
  near(t.clipEnd(c), 8);
});

test('a clip never runs past its media, and lasts whole frames', () => {
  const t = page();
  for (const speed of [0.1, 0.37, 0.8, 1.7, 3.3, 10]) {
    const c = clip(1, 'V1', 0, 1.3, 20);
    t.tl.clips = [c];
    t.changeSpeed([c], { speed });
    assert.ok(c.out <= 20 + 1e-9, `${speed}: ends at ${c.out}`);
    near(t.clipLen(c) * 30, Math.round(t.clipLen(c) * 30));
  }
});

test('picture and sound change together, and what follows moves along', () => {
  const t = page();
  const pair = (id, link, start) => [
    clip(id, 'V1', start, 0, 4, { link, use: 'video' }),
    clip(id + 1, 'A1', start, 0, 4, { link, use: 'audio' }),
  ];
  const music = clip(9, 'A2', 0, 0, 12);
  t.tl.clips = [...pair(1, 1, 0), ...pair(3, 2, 4), ...pair(5, 3, 10), music];
  t.changeSpeed([t.tl.clips[0]], { speed: 0.5 });
  assert.deepStrictEqual([...t.tl.clips.map((c) => c.start)], [0, 0, 8, 8, 14, 14, 0]);
  t.changeSpeed([t.tl.clips[2]], { speed: 4 });
  assert.deepStrictEqual([...t.tl.clips.map((c) => c.start)], [0, 0, 8, 8, 11, 11, 0]);
  assert.ok(!music.speed, 'what is on other tracks stays');
});

test('nothing is covered when a linked half has no room to move back', () => {
  const t = page();
  const c = clip(1, 'V1', 0, 0, 4);
  const other = clip(2, 'A1', 0, 0, 3.5);
  const [picture, sound] = [clip(3, 'V1', 4, 0, 2, { link: 1 }), clip(4, 'A1', 4, 0, 2, { link: 1 })];
  t.tl.clips = [c, other, picture, sound];
  t.changeSpeed([c], { speed: 2 });
  assert.deepStrictEqual([picture.start, sound.start], [3.5, 3.5]);
});

test('cuts land on the same picture as before', () => {
  const t = page();
  const c = clip(1, 'V1', 0, 2, 10, { speed: 2 });
  t.tl.clips = [c];
  const right = t.splitClip(c, 1);
  assert.deepStrictEqual([c.out, right.in, right.speed], [4, 4, 2]);
  t.clearRange('V1', 2, 3);
  assert.deepStrictEqual([...t.tl.clips.map((x) => [x.start, x.in, x.out].join())], ['0,2,4', '1,4,6', '3,8,10']);
});

test('the slider spreads the speeds evenly', () => {
  const t = page();
  near(t.speedAlong(1), 0.5);
  for (const speed of [0.1, 0.5, 2, 10]) near(t.speedAt(t.speedAlong(speed)), speed);
});

// An engine player for a steady tone of `hz`.
const tonePlayer = (hz, seconds) => () => {
  let n = 0;
  let over = false;
  return {
    start: (at) => (n = Math.round(at * RATE)),
    stop: nothing,
    ended: () => over,
    readAudio(most) {
      const frames = Math.min(most / 2, seconds * RATE - n);
      over = frames <= 0;
      const s = new Float32Array(Math.max(0, frames) * 2);
      for (let i = 0; i < s.length; i++) s[i] = Math.sin((2 * Math.PI * hz * (n + (i >> 1))) / RATE);
      n += Math.max(0, frames);
      return s;
    },
  };
};

test('sound keeps its pitch at any speed', () => {
  for (const speed of [0.5, 0.75, 1.5, 3]) {
    const t = page(tonePlayer(300, 20));
    const c = clip(1, 'A1', 0, 0, 18, { speed });
    t.tl.clips = [c];
    const sound = t.openSound(c, 1);
    let [last, up, made, loud] = [0, 0, 0, 0];
    while (made < 4 * RATE) {
      const s = sound.readAudio(RATE / 2);
      for (let i = 0; i < s.length; i += 2, made++) {
        if (last < 0 && s[i] >= 0) up++;
        last = s[i];
        loud = Math.max(loud, Math.abs(s[i]));
      }
    }
    near((up / made) * RATE, 300, 4);
    assert.ok(loud > 0.95 && loud < 1.05, `${speed}: ${loud}`);
  }
});

test('songs at other speeds still blend in step', () => {
  const t = page();
  const song = (bpm, first) => ({ kind: 'audio', info: { audio: {}, duration: 90 }, beat: { bpm, first, sure: 1 } });
  const a = { ...clip(1, 'A1', 0, 2, 47, { speed: 1.5 }), m: song(80, 0.31) };
  const b = { ...clip(2, 'A1', 30, 10, 37, { speed: 0.9 }), m: song(140, 0.17) };
  Object.assign(b, { tin: 8, tinKind: 'beat', tinMix: 'smooth' });
  t.tl.clips = [a, b];
  for (let at = 26.01; at < 34; at += 0.37) {
    const beats = (c) => ((t.soundTime(c, at) - c.m.beat.first) * c.m.beat.bpm) / 60;
    const gap = beats(a) - beats(b);
    near(gap, Math.round(gap));
  }
  near(t.soundTime(a, 26), t.mediaTime(a, 26));
  near(t.soundTime(b, 34), t.mediaTime(b, 34));
});
