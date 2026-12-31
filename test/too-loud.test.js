'use strict';
// Touch up's too-loud moments (src/app/touchup/too-loud.js): found in the finished mix, and
// only they are turned down.
const test = require('node:test');
const assert = require('node:assert');
const { RATE, soundOf, tone, openWindow, hear } = require('./edit-sound');

class ExportStopped extends Error {}
const names = ['tameLoud', 'dipLine', 'dipAt', 'loudMoments', 'splitClip', 'withEffect'];
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const quiet = { stopped: false, progress() {} };

function open() {
  const waitFor = async (ready) => {
    while (!ready()) await wait(1);
  };
  const w = openWindow(names, { ExportStopped, pause: wait, waitFor }, [
    ...['fx/clip-pair.js', 'sound/levels.js', 'sound/volume-line.js', 'export/render-sound.js', 'touchup/too-loud.js'],
  ]);
  let id = 1;
  const add = (track, m, effects = []) => {
    const c = { id: id++, m, track, start: 0, in: 0, out: 12, effects, tin: 0, tout: 0 };
    w.tl.clips.push(c);
    return c;
  };
  return { ...w, add };
}

// A voice at 0.4, that is `loud` from one second to another.
const voice = (from, to, loud) => soundOf(12, (n) => tone(200, n >= from * RATE && n < to * RATE ? loud : 0.4)(n));
const loudest = (s, a, b) => s.slice(2 * a * RATE, 2 * b * RATE).reduce((most, x) => Math.max(most, Math.abs(x)), 0);
const near = (a, b, off = 0.01) => assert.ok(Math.abs(a - b) < off, `${a} is not ${b}`);

test('two microphones that are only too loud together go down there, and nowhere else', async () => {
  const w = open();
  const clips = [w.add('A1', voice(5, 6, 0.8)), w.add('A2', voice(5, 6, 0.8))];
  const [moment, ...more] = await w.tameLoud([0, 12], clips, quiet);
  assert.strictEqual(more.length, 0);
  near(moment.from, 5);
  near(moment.to, 6);
  near(moment.db, 4.08, 0.05);
  assert.strictEqual(moment.left, false);
  const s = await hear(w.mixedEdit(0), 12);
  near(loudest(s, 0, 4.8), 0.8);
  near(loudest(s, 6.4, 12), 0.8);
  const now = loudest(s, 4.8, 6.4);
  assert.ok(now < 1 && now > 0.85, `${now}`);
});

test('a dip holds behind an effect that evens out the voice, and across a cut', async () => {
  const w = open();
  const clip = w.add('A1', voice(5, 7, 0.5), [w.makeEffect('volume', { level: 10 }), w.makeEffect('leveler')]);
  w.tl.clips.push({ ...w.add('A2', voice(5, 7, 0.7)), id: 99, start: 6, in: 6 });
  w.tl.clips[1].out = 6;
  const moments = await w.tameLoud([0, 12], w.tl.clips, quiet);
  assert.ok(moments.length > 0 && moments.every((m) => !m.left));
  assert.ok(loudest(await hear(w.mixedEdit(0), 12), 0, 12) <= 1.012);
  assert.strictEqual(clip.effects.at(-1).type, 'volume');
  assert.strictEqual(clip.effects.length, 3);
});

test('what something else makes too loud is told, and the voice under it stays', async () => {
  const w = open();
  const clip = w.add('A1', voice(20, 21, 0));
  w.add('A2', voice(5, 6, 1.5));
  const [moment] = await w.tameLoud([0, 12], [clip], quiet);
  assert.strictEqual(moment.left, true);
  assert.strictEqual(clip.effects.length, 0);
});

test('nothing changes when nothing is too loud, or when it is stopped', async () => {
  const w = open();
  const clip = w.add('A1', voice(5, 6, 0.99));
  assert.strictEqual((await w.tameLoud([0, 12], [clip], quiet)).length, 0);
  assert.strictEqual(clip.effects.length, 0);
  const loud = w.add('A2', voice(5, 6, 0.9));
  const job = { stopped: false, progress: (x) => (job.stopped = x > 0.8) };
  await assert.rejects(w.tameLoud([0, 12], [clip, loud], job), ExportStopped);
  assert.strictEqual(clip.effects.length + loud.effects.length, 0);
});

test('a dip is as deep as every moment needs, and never climbs or falls in a jump', () => {
  const w = open();
  let seed = 7;
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 50; round++) {
    const needs = new Map(Array.from({ length: 12 }, () => [20 + Math.floor(chance() * 60), 1 + chance() * 9]));
    const line = w.dipLine(needs);
    for (const [n, db] of needs)
      for (const t of [n, n + 0.5, n + 1]) assert.ok(w.dipAt(line, t * 0.05) <= -db + 1e-6, `${round}: ${n}`);
    line.slice(1).forEach(([t, v], i) => {
      const [t0, v0] = line[i];
      assert.ok(t >= t0 - 1e-9 && v <= 0 && v0 <= 0);
      assert.ok(v0 - v <= 60 * (t - t0) + 1e-6 && v - v0 <= 20 * (t - t0) + 1e-6, 'it slides');
    });
    assert.deepStrictEqual([line[0][1], line.at(-1)[1]], [0, 0]);
  }
});

test('moments close together are told as one', () => {
  const w = open();
  const told = w
    .loudMoments(
      new Map([
        [60, 2],
        [10, 1],
        [15, 3],
      ]),
    )
    .map((m) => [m.from, m.to, m.db]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(told)), [
    [0.5, 0.8, 3],
    [3, 3.0500000000000003, 2],
  ]);
});
