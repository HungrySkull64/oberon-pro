'use strict';
// Checks the ways to mix two songs: how loud each is, what happens to its sound,
// and where a new blend is put (src/app/sound/mixes.js, song-shape.js,
// blend-math.js and sound-transitions.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const RATE = 48000;
const files = [
  ...['tracks', 'timeline', 'edits', 'links'].map((f) => `timeline/${f}.js`),
  'fx/clip-effects.js',
  'fx/sound.js',
  'fx/transition-span.js',
  ...['song-shape', 'blend-math', 'mixes', 'sound-transitions'].map((f) => `sound/${f}.js`),
];
const names = [
  ...['tl', 'blendsOf', 'mixLevel', 'matchedLoudness', 'applyBlendMix', 'barLevels', 'windsDownAt', 'getsGoingAt'],
  ...['suitedMix', 'planBlend', 'setSoundStyle', 'soundStyleOf', 'SOUND_STYLES'],
];
const around = () => ({ project: { fps: 30 }, AUDIO_RATE: RATE, FX_RATE: RATE, EFFECT_BY_TYPE: new Map() });

// Two songs at 120 that meet at 30 s, with 8 s of blend around it.
function pair(mix, more) {
  const t = load(files, names, around());
  const song = () => ({ kind: 'audio', info: { audio: {}, duration: 60 }, beat: { bpm: 120, first: 0, sure: 1 } });
  const clip = (id, start, end) => ({
    ...{ id, m: song(), track: 'A1', start, in: 10, out: 10 + end - start, effects: [], tin: 0, tout: 0 },
  });
  const [a, b] = [clip(1, 0, 30), clip(2, 30, 60)];
  Object.assign(b, { tin: 8, tinKind: 'beat', tinMix: mix, ...more });
  t.tl.clips = [a, b];
  return { t, a, b };
}

const near = (x, y, off = 1e-6) => assert.ok(Math.abs(x - y) < off, `${x} should be ${y}`);

test('every mix starts with only the first song and ends with only the second', () => {
  for (const mix of ['smooth', 'bass', 'filter']) {
    const { t, a, b } = pair(mix);
    const [out, into] = [t.blendsOf(a)[0], t.blendsOf(b)[0]];
    assert.deepStrictEqual([out.side, into.side], ['leaving', 'arriving']);
    for (const [at, first, second] of [
      [26, 1, 0],
      [34, 0, 1],
    ]) {
      near(t.mixLevel(out, at), first);
      near(t.mixLevel(into, at), second);
    }
    for (let at = 26; at < 34; at += 0.1) {
      const power = t.mixLevel(out, at) ** 2 + t.mixLevel(into, at) ** 2;
      near(power, 1);
    }
  }
});

test('a clip saved without a way of mixing stays the plain blend', () => {
  const { t, a, b } = pair(undefined);
  assert.strictEqual(t.blendsOf(a).length + t.blendsOf(b).length, 0);
  assert.strictEqual(t.soundStyleOf(b), 'smooth');
});

test('a quiet song and a loud one meet in loudness', () => {
  const { t, a, b } = pair('smooth');
  a.m.peaks = new Float32Array(100).fill(0.5);
  b.m.peaks = new Float32Array(100).fill(0.25);
  const [out, into] = [t.blendsOf(a)[0], t.blendsOf(b)[0]];
  near(t.matchedLoudness(out, a, 26), 1);
  near(t.matchedLoudness(into, b, 34), 1);
  for (let at = 26; at <= 34; at += 0.5)
    near(0.5 * t.matchedLoudness(out, a, at), 0.25 * t.matchedLoudness(into, b, at));
});

// Runs `seconds` of clip c from `from` through its blend, in blocks of `block`.
function mixed({ t }, c, from, seconds, block, value) {
  const all = new Float32Array(seconds * RATE * 2);
  for (let i = 0; i < all.length; i++) all[i] = value(from + (i >> 1) / RATE);
  const state = {};
  for (let at = 0; at < seconds * RATE; at += block) {
    const n = Math.min(block, seconds * RATE - at);
    t.applyBlendMix(c, all.subarray(2 * at, 2 * (at + n)), n, from + at / RATE, state);
  }
  return all;
}
const tone = (hz) => (at) => 0.5 * Math.sin(2 * Math.PI * hz * at);
function loudest(s, from, to) {
  let most = 0;
  for (let i = Math.round(from * RATE) * 2; i < to * RATE * 2; i++) most = Math.max(most, Math.abs(s[i]));
  return most;
}

test('the bass changes hands at the cut, and only the bass', () => {
  const p = pair('bass');
  const [low, high] = [55, 2000];
  const first = mixed(p, p.a, 26, 8, 12000, tone(low));
  assert.ok(loudest(first, 1, 3) > 0.45 && loudest(first, 5, 7) < 0.06);
  const second = mixed(p, p.b, 26, 8, 12000, tone(low));
  assert.ok(loudest(second, 1, 3) < 0.06 && loudest(second, 5, 7) > 0.45);
  for (const c of [p.a, p.b]) assert.ok(loudest(mixed(p, c, 26, 8, 12000, tone(high)), 1, 7) > 0.48);
});

test('a sweep thins the first song out and opens the second up', () => {
  const p = pair('filter');
  const first = mixed(p, p.a, 26, 8, 12000, tone(150));
  assert.ok(loudest(first, 0.2, 0.6) > 0.45 && loudest(first, 6, 7) < 0.02);
  const second = mixed(p, p.b, 26, 8, 12000, tone(4000));
  assert.ok(loudest(second, 0.2, 0.6) < 0.05 && loudest(second, 7, 7.9) > 0.45);
});

test('an echo repeats the last beat, quieter each time', () => {
  const p = pair('echo', { tinAt: 0, tin: 3 });
  // A click on every beat; the clip ends at 30.
  const clicks = (at) => (((at % 0.5) + 0.5) % 0.5 < 0.01 && at < 29.9 ? 0.8 : 0);
  const s = mixed(p, p.a, 28, 5, 12000, clicks);
  assert.ok(loudest(s, 1.4, 1.6) > 0.79, 'untouched before the cut');
  const echoes = [2, 2.5, 3, 3.5].map((at) => loudest(s, at - 0.1, at + 0.1));
  assert.ok(echoes[0] > 0.3, `first echo ${echoes[0]}`);
  for (let i = 1; i < echoes.length; i++) assert.ok(echoes[i] < echoes[i - 1] * 0.8 && echoes[i] > 0.02, `${echoes}`);
});

test('the size of the blocks makes no difference', () => {
  const noise = (at) => Math.sin(at * 12345.678) * Math.sin(at * 543.21) * 0.6;
  for (const mix of ['bass', 'filter', 'echo']) {
    const p = pair(mix, mix === 'echo' ? { tinAt: 0 } : {});
    for (const c of [p.a, p.b]) {
      const [x, y] = [mixed(p, c, 28, 4, 12000, noise), mixed(p, c, 28, 4, 1777, noise)];
      const off = x.reduce((most, v, i) => Math.max(most, Math.abs(v - y[i])), 0);
      assert.ok(off < 1e-3, `${mix}: ${off}`);
    }
  }
});

// A song's waveform, 10 peaks a second: 2 s bars at 120.
const waveOf = (...parts) => parts.flatMap(([bars, level]) => new Array(bars * 20).fill(level));
const beat = { bpm: 120, first: 0 };

test('a quiet ending and a build-up are found', () => {
  const { t } = pair('smooth');
  const shape = (...parts) => {
    const peaks = waveOf(...parts);
    return t.barLevels(peaks, 10, beat, [0, peaks.length / 10]);
  };
  assert.strictEqual(t.windsDownAt(shape([16, 0.8], [6, 0.3])), 32);
  assert.strictEqual(t.windsDownAt(shape([16, 0.8], [2, 0.3])), null, 'too short to matter');
  assert.strictEqual(t.getsGoingAt(shape([8, 0.2], [16, 0.8])), 16);
  assert.strictEqual(t.getsGoingAt(shape([20, 0.8])), null);
});

test('the way to mix suits the songs', () => {
  const { t } = pair('smooth');
  assert.deepStrictEqual(
    [
      [124, 126],
      [100, 124],
      [90, 128],
    ].map(([x, y]) => t.suitedMix(x, y)),
    ['bass', 'filter', 'echo'],
  );
});

test('an echo plan cuts on a bar line and starts the next song where it gets going', () => {
  const { t, a, b } = pair('echo');
  Object.assign(a, { in: 0, out: 59 });
  Object.assign(b, { in: 0, out: 60 });
  const bars = t.barLevels(waveOf([8, 0.2], [22, 0.8]), 10, beat, [0, 60]);
  const p = plain(t.planBlend(a, b, { span: [0, 59], bars: [] }, { span: [0, 60], bars }, 'echo'));
  assert.deepStrictEqual([p.out, p.in, p.mix, p.at], [58, 16, 'echo', 0]);
});

test('changing the style keeps the place, but an echo starts at the cut', () => {
  const { t, b } = pair('bass');
  for (const [style] of t.SOUND_STYLES) {
    t.setSoundStyle(b, style);
    assert.strictEqual(t.soundStyleOf(b), style);
    assert.strictEqual(b.tinAt ?? 50, style === 'echo' ? 0 : 50);
  }
  t.setSoundStyle(b, 'dissolve');
  assert.deepStrictEqual([b.tinKind, 'tinMix' in b, b.tinAt], ['dissolve', false, 50]);
});
