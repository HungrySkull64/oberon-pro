'use strict';
// Repairing recordings (engine/core/src/sound/) on a made-up voice with made-up trouble, and keeping the
// result in step with the timeline (playback/heard-sound.js).
const test = require('node:test');
const assert = require('node:assert');
const { engine } = require('../src/main/engine');
const { load } = require('./window-script');
const files = require('./effect-files');

const RATE = 48000;
const SECONDS = 8;
const window = { AUDIO_RATE: RATE };
const names = ['makeEffect', 'withSoundEffects', 'soundDelay', 'EFFECT_BY_TYPE', 'openHeardSound'];
const fx = load([...files, 'playback/heard-sound.js'], names, window);

let seed = 1;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 31 - 1;
};
// Is someone talking at t? Two seconds on, one off.
const talking = (t) => t % 3 < 2;

// Both ears the same: at(t, i) for every moment.
function sound(at) {
  const s = new Float32Array(2 * RATE * SECONDS);
  for (let i = 0; i < s.length / 2; i++) s[2 * i] = s[2 * i + 1] = at(i / RATE, i);
  return s;
}
// A buzzy voice that glides, with syllables.
function voice() {
  let turn = 0;
  return sound((t) => {
    turn += (2 * Math.PI * (150 + 30 * Math.sin(3 * t))) / RATE;
    if (!talking(t)) return 0;
    let v = 0;
    for (let n = 1; n < 20; n++) v += Math.sin(turn * n) / n;
    return 0.12 * v * Math.abs(Math.sin(4 * Math.PI * t));
  });
}
const mix = (a, b) => a.map((v, i) => v + b[i]);
const run = (type, params, s) => fx.withSoundEffects([fx.makeEffect(type, params)], s, 0);
const tuned = async (type, s) => run(type, fx.EFFECT_BY_TYPE.get(type).tune(await engine.checkSound([s])), s);

// dB: how loud the pauses are, and how much louder a sound is than what differs from it.
const db = (x) => 10 * Math.log10(x + 1e-14);
function pauses(s) {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < s.length; i += 2) {
    const t = i / 2 / RATE;
    if (t % 3 < 2.3 || t % 3 > 2.8) continue;
    sum += s[i] * s[i];
    n++;
  }
  return db(sum / n);
}
function likeness(s, clean) {
  let same = 0;
  let other = 0;
  for (let i = RATE; i < s.length - RATE; i++) {
    same += clean[i] * clean[i];
    other += (s[i] - clean[i]) ** 2;
  }
  return db(same) - db(other);
}

const clean = voice();

test('with nothing to take out, sound comes through untouched and in step', () => {
  for (const [type, params] of [
    ['denoise', { amount: 0 }],
    ['dry', { amount: 0 }],
    ['clicks', { amount: 0 }],
  ])
    assert.ok(likeness(run(type, params, clean), clean) > 100, type);
});

test('steady noise goes, and the voice stays', async () => {
  const noisy = mix(
    clean,
    sound(() => random() * 0.02),
  );
  const better = await tuned('denoise', noisy);
  assert.ok(pauses(better) < pauses(noisy) - 18, `${pauses(noisy)} to ${pauses(better)}`);
  assert.ok(likeness(better, clean) > likeness(noisy, clean) + 3);
});

test('wind goes, also between words', async () => {
  let slow = 0;
  let slower = 0;
  const wind = sound((t) => {
    slow = slow * 0.995 + random() * 0.005;
    slower = slower * 0.99 + slow * 0.01;
    return slower * 8 * Math.abs(Math.sin(t * 1.3));
  });
  const windy = mix(clean, wind);
  assert.ok((await engine.checkSound([windy])).wind >= 60);
  assert.strictEqual((await engine.checkSound([clean])).wind, 0);
  assert.ok(pauses(await tuned('wind', windy)) < pauses(windy) - 18);
});

test('hum is told apart by its pitch and taken out', async () => {
  for (const base of [50, 60]) {
    const hum = sound((t) =>
      [1, 2, 3, 5].reduce((sum, n) => sum + (0.02 / n) * Math.sin(2 * Math.PI * base * n * t), 0),
    );
    const humming = mix(clean, hum);
    const heard = await engine.checkSound([humming]);
    assert.strictEqual(heard.hum, base);
    assert.ok(pauses(await tuned('hum', humming)) < pauses(humming) - 18);
  }
  assert.strictEqual((await engine.checkSound([clean])).hum, 0);
});

test('clicks are mended and cut-off peaks rebuilt', async () => {
  const clicking = clean.slice();
  for (let i = RATE; i < clicking.length - RATE; i += 14000)
    for (let k = 0; k < 16; k++) clicking[i + k] += 0.4 * random();
  assert.ok(likeness(run('clicks', {}, clicking), clean) > likeness(clicking, clean) + 8);
  const cut = clean.map((v) => Math.max(-0.15, Math.min(0.15, v)));
  const { top } = await engine.checkSound([cut]);
  assert.ok(top > 0.14 && top <= 0.15, `cut at ${top}`);
  assert.strictEqual((await engine.checkSound([clean])).top, 0);
  const whole = run('unclip', { ...fx.EFFECT_BY_TYPE.get('unclip').tune({ top }), level: 0 }, cut);
  assert.ok(likeness(whole, clean) > likeness(cut, clean) + 2);
});

test('a quiet recording is brought up to the loudness asked for', async () => {
  const quiet = clean.map((v) => v * 0.05);
  const loud = await tuned('rescue', quiet);
  let sum = 0;
  let most = 0;
  for (const v of loud) {
    sum += v * v;
    most = Math.max(most, Math.abs(v));
  }
  assert.ok(db(sum / loud.length) > -33, `${db(sum / loud.length)} dB`);
  assert.ok(most <= 0.9);
});

test('sound without a pause is not taken for noise', async () => {
  const steady = sound((t) => 0.1 * Math.sin(2 * Math.PI * 440 * t));
  const heard = await engine.checkSound([steady]);
  assert.strictEqual(fx.EFFECT_BY_TYPE.get('denoise').tune(heard).amount, 0);
  assert.strictEqual(fx.EFFECT_BY_TYPE.get('rescue').tune(heard).noise, 0);
});

test('silence has nothing to go by', async () => {
  assert.strictEqual(await engine.checkSound([new Float32Array(2 * RATE)]), null);
});

// ---------- In step with the timeline ----------

// A player that gives out `s` in uneven pieces, now and then with nothing ready.
function playerOf(s) {
  let at = 0;
  let turn = 0;
  return {
    readAudio(most) {
      if (++turn % 3 === 0) return new Float32Array(0);
      const part = s.slice(at, at + Math.min(most, 2 * (700 + 137 * (turn % 5))));
      at += part.length;
      return part;
    },
    ended: () => at >= s.length,
    stop() {},
  };
}
function playedBack(clip, s) {
  window.openSound = () => playerOf(s);
  Object.assign(window, { soundTime: (c, t) => t, bentParts: () => [], playsOtherwise: () => false });
  const heard = fx.openHeardSound(clip, 0);
  const got = [];
  while (!heard.ended()) got.push(...heard.readAudio(24000));
  return Float32Array.from(got);
}

test('a clip with late effects is heard in step, to its very end', () => {
  const short = clean.slice(0, RATE * 2);
  const effects = [fx.makeEffect('denoise', { amount: 12 }), fx.makeEffect('unclip'), fx.makeEffect('volume')];
  assert.ok(fx.soundDelay(effects) > 2048);
  const got = playedBack({ effects }, short);
  const whole = fx.withSoundEffects(effects, short, 0);
  assert.strictEqual(got.length, short.length);
  assert.ok(got.every((v, i) => Math.abs(v - whole[i]) < 1e-6));
  assert.deepStrictEqual(playedBack({ effects: [] }, short), short);
});
