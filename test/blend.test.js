'use strict';
// Checks beat blends: that both songs' beats fall together all the way through,
// that nothing changes outside the blend, and that stretching keeps time.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const RATE = 48000;
const files = [
  'timeline/tracks.js',
  'timeline/timeline.js',
  'timeline/edits.js',
  'timeline/links.js',
  'fx/clip-effects.js',
  'fx/transition-span.js',
  'sound/song-shape.js',
  'sound/blend-math.js',
  'sound/mixes.js',
  'sound/stretch.js',
  'playback/recall.js',
];
const names = ['tl', 'beatBlend', 'bentParts', 'soundTime', 'planBlend', 'musicSpan', 'countBeatsBy', 'openSound'];
const page = (makePlayer) =>
  load(files, names, { project: { fps: 30 }, AUDIO_RATE: RATE, EFFECT_BY_TYPE: new Map(), makePlayer });

const song = (bpm, first, seconds = 60) => ({
  kind: 'audio',
  info: { audio: {}, duration: seconds },
  beat: { bpm, first, sure: 1 },
});
const clip = (id, m, start, from, to, more) => ({
  id,
  m,
  track: 'A1',
  start,
  in: from,
  out: to,
  effects: [],
  tin: 0,
  tout: 0,
  ...more,
});

function pair(t, bpmA, bpmB, len = 8) {
  const a = clip(1, song(bpmA, 0.31), 0, 2, 32);
  const b = clip(2, song(bpmB, 0.17), 30, 10, 40, { tin: len, tinKind: 'beat' });
  t.tl.clips = [a, b];
  return [a, b];
}
// How far media time s is from a beat of the song, in beats.
const offBeat = (m, s, by = 1) => {
  const x = ((s - m.beat.first) * m.beat.bpm * by) / 60;
  return x - Math.floor(x);
};

test('beats fall together all through the blend', () => {
  const t = page();
  for (const [x, y] of [
    [100, 120],
    [128, 126],
    [140, 72],
    [85, 170],
  ]) {
    const [a, b] = pair(t, x, y);
    const by = t.countBeatsBy(x, y);
    for (let at = 26.01; at < 34; at += 0.37) {
      const gap = offBeat(a.m, t.soundTime(a, at)) - offBeat(b.m, t.soundTime(b, at), by);
      assert.ok(Math.abs(gap - Math.round(gap)) < 1e-6, `${x} into ${y} at ${at}: ${gap}`);
    }
  }
});

test('outside the blend both songs play as they are', () => {
  const t = page();
  const [a, b] = pair(t, 100, 120);
  for (const [c, at] of [
    [a, 10],
    [a, 26],
    [b, 34],
    [b, 50],
  ])
    assert.ok(Math.abs(t.soundTime(c, at) - (c.in + at - c.start)) < 1e-9);
  b.tinAt = 25; // moved off the middle of the cut
  assert.strictEqual(t.bentParts(b)[0].from, 28);
  const gap = offBeat(a.m, t.soundTime(a, 31)) - offBeat(b.m, t.soundTime(b, 31));
  assert.ok(Math.abs(gap - Math.round(gap)) < 1e-6, 'and still in step');
  b.tinKind = 'dissolve';
  assert.strictEqual(t.bentParts(a).length + t.bentParts(b).length, 0);
  b.tinKind = 'beat';
  delete a.m.beat;
  assert.strictEqual(t.bentParts(b).length, 0, 'an ordinary crossfade until the tempo is known');
});

// Where a song has music, all of it about as full.
const music = (from, to) => ({ span: [from, to], bars: [] });

test('a new blend trims whole songs just enough to overlap, and lines up bars', () => {
  const t = page();
  const a = clip(1, song(100, 0.3), 0, 0, 60);
  const b = clip(2, song(125, 0.2), 60, 0, 60);
  const p = t.planBlend(a, b, music(0, 58), music(1, 60), 'smooth');
  assert.ok(p.len > 6 && p.len <= 16);
  assert.ok(p.out < 58 && p.out > 46, `stops at ${p.out}`);
  assert.ok(p.in > 1 && p.in < 10, `begins at ${p.in}`);
  Object.assign(a, { out: p.out });
  Object.assign(b, { start: p.out, in: p.in, tin: p.len, tinKind: 'beat' });
  t.tl.clips = [a, b];
  const blend = t.beatBlend(a, b);
  assert.ok(blend.a(blend.to) <= 58.05, 'the first song lasts to the end of the blend');
  assert.ok(blend.b(blend.from) >= 0.95, 'the second has begun by its start');
  const bars = (m, s) => ((s - m.beat.first) * m.beat.bpm) / 240;
  const gap = bars(a.m, blend.a(58)) - bars(b.m, blend.b(58));
  assert.ok(Math.abs(gap - Math.round(gap)) < 0.01, `bars are ${gap} apart`);
  assert.strictEqual(
    t.planBlend(clip(3, a.m, 0, 0, 1), b, music(0, 58), music(0, 60), 'smooth'),
    null,
    'too short to blend',
  );
});

test('finds where the music starts and stops', () => {
  const t = page();
  const peaks = [0, 0, 0.01, 0.5, 0.9, 0.7, 0.2, 0.05, 0];
  assert.deepStrictEqual([...t.musicSpan(peaks, 10)], [0.3, 0.7]);
});

// An engine player for made-up sound: value(n) is media sample n.
const fakePlayer = (value, seconds) => () => {
  let n = 0;
  let over = false;
  return {
    start: (t) => {
      n = Math.round(t * RATE);
    },
    stop() {},
    ended: () => over,
    readAudio(most) {
      const frames = Math.min(most / 2, seconds * RATE - n);
      if (frames <= 0) {
        over = true;
        return new Float32Array(0);
      }
      const s = Float32Array.from({ length: frames * 2 }, (_, i) => value(n + (i >> 1)));
      n += frames;
      return s;
    },
  };
};

function readAll(t, c, from, to) {
  const sound = t.openSound(c, from);
  const out = [];
  while (out.length < (to - from) * RATE) {
    const s = sound.readAudio(RATE / 2);
    if (!s.length) break;
    for (let i = 0; i < s.length; i += 2) out.push(s[i]);
  }
  return out;
}

test('stretching keeps the pitch and the timing', () => {
  // A steady tone with a short louder burst on every beat.
  const bpm = 100;
  const beat = (60 / bpm) * RATE;
  const value = (n) => {
    const since = (((n - 0.31 * RATE) % beat) + beat) % beat;
    return Math.sin((2 * Math.PI * 330 * n) / RATE) * (since < 0.03 * RATE ? 0.9 : 0.2);
  };
  const t = page(fakePlayer(value, 60));
  const [a] = pair(t, bpm, 120);
  const out = readAll(t, a, 24, 34);
  assert.ok(out.length >= 10 * RATE);
  // Untouched before the blend.
  for (let i = 0; i < 1.9 * RATE; i += 997) assert.ok(Math.abs(out[i] - value(26 * RATE + i)) < 1e-6);
  // Crossings per second give the pitch.
  let up = 0;
  for (let i = 3 * RATE; i < 9 * RATE; i++) if (out[i - 1] < 0 && out[i] >= 0) up++;
  assert.ok(Math.abs(up / 6 - 330) < 4, `heard ${up / 6} Hz`);
  // Each burst comes where the blend says it should.
  let last = -RATE;
  let bursts = 0;
  for (let i = 0; i < 9.9 * RATE; i++) {
    if (Math.abs(out[i]) < 0.6 || i - last < 0.2 * RATE) continue;
    last = i;
    bursts++;
    const off = offBeat(a.m, t.soundTime(a, 24 + i / RATE)) * 0.6;
    assert.ok(Math.min(off, 0.6 - off) < 0.02, `a beat is ${off} s late`);
  }
  assert.ok(bursts >= 17 && bursts <= 19, `${bursts} beats`);
});

test('a song that runs out ends instead of waiting for ever', () => {
  const t = page(fakePlayer(() => 0.5, 33));
  const [a] = pair(t, 100, 120);
  const out = readAll(t, a, 24, 40);
  assert.ok(out.length > 6 * RATE && out.length < 9 * RATE);
});
