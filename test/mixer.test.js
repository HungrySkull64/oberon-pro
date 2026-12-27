'use strict';
// The mixer (src/app/mixer/): tracks with a fader, sides and effects, added up.
const test = require('node:test');
const assert = require('node:assert');
const { RATE, soundOf, tone, openWindow, hear } = require('./edit-sound');

const names = [
  ...['stripMeters', 'setStripLevel', 'stripClip', 'usesMixer', 'snapshot', 'commit', 'withEffect', 'withKeys'],
  ...['EFFECTS', 'MIX'],
];
const media = new Map(); // tones by pitch and loudness

function open() {
  const w = openWindow(names);
  let id = 1;
  const add = (track, start, len, level = 0.2, hz = 220) => {
    const key = `${level} ${hz}`;
    if (!media.has(key)) media.set(key, soundOf(20, tone(hz, level)));
    const m = media.get(key);
    const c = { id: id++, m, track, start, in: 1, out: 1 + len, effects: [], tin: 0, tout: 0 };
    w.tl.clips.push(c);
    return c;
  };
  return { ...w, add };
}
const read = hear;
const loudest = (s, a, b, ch = 0) => {
  let most = 0;
  for (let i = Math.round(a * RATE); i < b * RATE; i++) most = Math.max(most, Math.abs(s[2 * i + ch]));
  return most;
};
const near = (a, b, off = 0.003) => assert.ok(Math.abs(a - b) < off, `${a} is not ${b}`);
const apart = (a, b) => a.reduce((most, x, i) => Math.max(most, Math.abs(x - b[i])), 0);

test('tracks are added up at their own level and side, and a muted one is left out', async () => {
  const w = open();
  w.add('A1', 0, 2, 0.1);
  w.add('A2', 1, 2, 0.2);
  w.setStripLevel('A1', -6);
  w.trackById('A2').pan = 100;
  const s = await read(w.mixedEdit(0), 4);
  near(loudest(s, 0.2, 0.9), 0.05);
  near(loudest(s, 2.2, 2.9, 0), 0);
  near(loudest(s, 2.2, 2.9, 1), 0.2);
  assert.strictEqual(loudest(s, 3.1, 4), 0);
  w.trackById('A1').mute = true;
  assert.strictEqual(loudest(await read(w.mixedEdit(0), 0.9), 0, 0.9), 0);
  w.setStripLevel('A2', -99);
  assert.strictEqual(w.trackById('A2').level, -60);
  assert.strictEqual(loudest(await read(w.mixedEdit(2), 0.5), 0, 0.5, 1), 0, 'all the way down is silent');
});

test('an effect on a track works on all its clips and rings on after them, but not on other tracks', async () => {
  const w = open();
  w.add('A1', 0, 1);
  w.trackById('A1').effects = [w.makeEffect('echo')];
  const s = await read(w.mixedEdit(0), 2);
  assert.ok(loudest(s, 1.05, 1.9) > 0.02, 'the echo goes on');
  w.trackById('A1').effects = [];
  w.trackById('A2').effects = [w.makeEffect('echo')];
  assert.strictEqual(loudest(await read(w.mixedEdit(0), 2), 1.05, 1.9), 0);
});

test('effects that hear ahead keep every track in step', async () => {
  const w = open();
  w.add('A1', 0.5, 1);
  w.add('A2', 0.5, 1);
  const late = w.EFFECTS.find((e) => e.type === 'limiter');
  const soft = { boost: 0, top: 0 };
  assert.ok(late.delay);
  const plain = await read(w.mixedEdit(0), 2);
  w.trackById('A1').effects = [w.makeEffect('limiter', soft)];
  near(apart(await read(w.mixedEdit(0), 2), plain), 0, 1e-6);
});

test('the pieces it is read in make no difference', async () => {
  const w = open();
  w.add('A1', 0, 1.7);
  w.add('A1', 1.7, 1, 0.3, 300);
  w.add('A2', 0.4, 2, 0.1, 90);
  w.trackById('A1').effects = [w.makeEffect('echo'), w.makeEffect('leveler')];
  w.trackById('A2').duck = { under: 'A1', by: 12, back: 500 };
  const whole = await read(w.mixedEdit(0), 3, 48000);
  near(apart(await read(w.mixedEdit(0), 3, 7000), whole), 0, 0.02);
});

test('music makes way for a voice, and comes back after it', async () => {
  const w = open();
  w.add('A2', 0, 6, 0.2);
  const voice = w.add('A1', 2, 1.5, 0.3, 500);
  w.trackById('A2').duck = { under: 'A1', by: 12, back: 200 };
  w.stripMeters.begin();
  await read(w.mixedEdit(0, { meters: w.stripMeters }), 6);
  const music = (t) => w.stripMeters.peak('A2', t, 0.1)[0];
  near(music(1.9), 0.2);
  near(music(3), 0.2 / 4, 0.004);
  near(music(5.8), 0.2, 0.004);
  // A track that isn't there any more, or is muted, asks for nothing.
  w.trackById(voice.track).mute = true;
  assert.ok(loudest(await read(w.mixedEdit(0), 4), 2.5, 3) > 0.19);
});

test('going back and changing one thing sounds as if it had been so all along', async () => {
  const w = open();
  w.add('A1', 0, 6);
  w.add('A2', 0.3, 5, 0.1, 330);
  const [t, other] = ['A1', 'A2'].map(w.trackById);
  other.effects = [w.makeEffect('echo')];
  const changes = [
    () => w.setStripLevel('A1', -12),
    () => (t.effects = [w.makeEffect('volume', { level: -9 })]),
    () => (w.tl.clips[1].effects = [w.makeEffect('pan', { pos: 80 })]),
    () => (other.mute = true),
  ];
  for (const change of changes) {
    const [straight, again] = [w.mixedEdit(0), w.mixedEdit(0, { back: 1 })];
    await read(straight, 1);
    await read(again, 1);
    const back = again.mark();
    await read(again, 0.6);
    assert.strictEqual(again.follow(), false);
    change();
    back();
    assert.ok(again.follow());
    straight.follow();
    near(apart(await read(again, 1), await read(straight, 1)), 0, 1e-6);
  }
});

test('it says which file it waits for, and in a hurry goes on without it', async () => {
  const w = open();
  const quiet = w.add('A1', 0, 3);
  w.add('A2', 0, 3, 0.3, 500);
  const edit = w.mixedEdit(0);
  assert.strictEqual(edit.readAudio(9600).length, 0, 'nothing can be decoded that soon');
  assert.ok([null, quiet.m, w.tl.clips[1].m].includes(edit.waitingFor));
  edit.hurry(true);
  const s = await read(edit, 1);
  assert.strictEqual(s.length, 2 * RATE);
  assert.ok(loudest(s, 0.8, 1) > 0.4, 'both are there later on');
  edit.stop();
});

test('a strip can be adjusted like a clip as long as the edit, and is undone with it', async () => {
  const w = open();
  w.add('A1', 0, 4);
  assert.ok(!w.usesMixer(w.TRACKS, { effects: [] }));
  const c = w.stripClip('A1');
  assert.strictEqual(c.out, 4);
  const before = w.snapshot();
  c.effects = w.withEffect(c.effects, w.makeEffect('volume'));
  const [e] = c.effects;
  c.effects = w.withKeys(c.effects, e.id, 'level', [
    { t: 1, v: 0, ease: 'linear' },
    { t: 3, v: -40, ease: 'linear' },
  ]);
  const s = await read(w.mixedEdit(0), 4);
  near(loudest(s, 0.1, 0.9), 0.2);
  near(loudest(s, 3.1, 3.9), 0.002, 0.001);
  assert.ok(w.usesMixer(w.TRACKS, { effects: [] }));
  assert.ok(!before.tracks.some((t) => t.effects?.length));
});
