'use strict';
// The mixer (src/app/mixer/): tracks with a fader, sides and effects, added up.
const test = require('node:test');
const assert = require('node:assert');
const { engine } = require('../src/main/engine');
const { load } = require('./window-script');
const files = require('./effect-files');
const { mixerFiles } = require('./mixer-files');

const RATE = 48000;

// `slow(m)`: true while a file isn't decoded yet.
function open(slow = () => false) {
  // A tone of the file's own pitch and loudness.
  const makePlayer = (m) => {
    let at = 0;
    return {
      start: (t) => (at = Math.round(t * RATE)),
      readAudio(most) {
        if (slow(m)) return new Float32Array(0);
        const s = new Float32Array(2 * Math.min(most >> 1, 4100, 20 * RATE - at));
        for (let i = 0; i < s.length; i += 2, at++)
          s[i] = s[i + 1] = m.level * Math.sin((2 * Math.PI * m.hz * at) / RATE);
        return s;
      },
      ended: () => at >= 20 * RATE,
      stop: () => {},
    };
  };
  const w = load(
    [
      ...files,
      'project/settings.js',
      ...['pace', 'clips', 'recall', 'heard-sound', 'sound'].map((f) => `playback/${f}.js`),
      ...mixerFiles,
      ...['song-shape', 'blend-math', 'mixes', 'stretch'].map((f) => `sound/${f}.js`),
    ],
    [
      ...['tl', 'trackById', 'mixedEdit', 'makeEffect', 'stripMeters', 'setStripLevel', 'stripClip', 'usesMixer'],
      ...['TRACKS', 'snapshot', 'commit', 'withEffect', 'withKeys', 'EFFECTS', 'MIX'],
    ],
    {
      ...{
        AUDIO_RATE: RATE,
        PREROLL: 0.6,
        preroll: () => 0.6,
        project: { fps: 30, volume: 0, mono: false, effects: [] },
      },
      ...{ structuredClone, makePlayer },
      window: { oberon: { openEars: (withPeak) => new engine.Ears(withPeak) } },
    },
  );
  let id = 1;
  const add = (track, start, len, level = 0.2, hz = 220) => {
    const m = { path: `${id}`, kind: 'audio', level, hz, info: { audio: {}, duration: 20 } };
    const c = { id: id++, m, track, start, in: 1, out: 1 + len, effects: [], tin: 0, tout: 0 };
    w.tl.clips.push(c);
    return c;
  };
  return { ...w, add };
}

// Reads `seconds` of an edit's sound.
function read(edit, seconds, most = 12000) {
  const out = new Float32Array(2 * Math.round(seconds * RATE));
  for (let at = 0, misses = 0; at < out.length;) {
    const s = edit.readAudio(Math.min(most, out.length - at));
    assert.ok(s.length || misses++ < 1000, 'it goes on');
    out.set(s, at);
    at += s.length;
  }
  return out;
}
const loudest = (s, a, b, ch = 0) => {
  let most = 0;
  for (let i = Math.round(a * RATE); i < b * RATE; i++) most = Math.max(most, Math.abs(s[2 * i + ch]));
  return most;
};
const near = (a, b, off = 0.003) => assert.ok(Math.abs(a - b) < off, `${a} is not ${b}`);
const apart = (a, b) => a.reduce((most, x, i) => Math.max(most, Math.abs(x - b[i])), 0);

test('tracks are added up at their own level and side, and a muted one is left out', () => {
  const w = open();
  w.add('A1', 0, 2, 0.1);
  w.add('A2', 1, 2, 0.2);
  w.setStripLevel('A1', -6);
  w.trackById('A2').pan = 100;
  const s = read(w.mixedEdit(0), 4);
  near(loudest(s, 0.2, 0.9), 0.05);
  near(loudest(s, 2.2, 2.9, 0), 0);
  near(loudest(s, 2.2, 2.9, 1), 0.2);
  assert.strictEqual(loudest(s, 3.1, 4), 0);
  w.trackById('A1').mute = true;
  assert.strictEqual(loudest(read(w.mixedEdit(0), 0.9), 0, 0.9), 0);
  w.setStripLevel('A2', -99);
  assert.strictEqual(w.trackById('A2').level, -60);
  assert.strictEqual(loudest(read(w.mixedEdit(2), 0.5), 0, 0.5, 1), 0, 'all the way down is silent');
});

test('an effect on a track works on all its clips and rings on after them, but not on other tracks', () => {
  const w = open();
  w.add('A1', 0, 1);
  w.trackById('A1').effects = [w.makeEffect('echo')];
  const s = read(w.mixedEdit(0), 2);
  assert.ok(loudest(s, 1.05, 1.9) > 0.02, 'the echo goes on');
  w.trackById('A1').effects = [];
  w.trackById('A2').effects = [w.makeEffect('echo')];
  assert.strictEqual(loudest(read(w.mixedEdit(0), 2), 1.05, 1.9), 0);
});

test('effects that hear ahead keep every track in step', () => {
  const w = open();
  w.add('A1', 0.5, 1);
  w.add('A2', 0.5, 1);
  const late = w.EFFECTS.find((e) => e.type === 'limiter');
  const soft = { boost: 0, top: 0 };
  assert.ok(late.delay);
  const plain = read(w.mixedEdit(0), 2);
  w.trackById('A1').effects = [w.makeEffect('limiter', soft)];
  near(apart(read(w.mixedEdit(0), 2), plain), 0, 1e-6);
});

test('the pieces it is read in make no difference', () => {
  const w = open();
  w.add('A1', 0, 1.7);
  w.add('A1', 1.7, 1, 0.3, 300);
  w.add('A2', 0.4, 2, 0.1, 90);
  w.trackById('A1').effects = [w.makeEffect('echo'), w.makeEffect('leveler')];
  w.trackById('A2').duck = { under: 'A1', by: 12, back: 500 };
  const whole = read(w.mixedEdit(0), 3, 48000);
  near(apart(read(w.mixedEdit(0), 3, 7000), whole), 0, 0.02);
});

test('music makes way for a voice, and comes back after it', () => {
  const w = open();
  w.add('A2', 0, 6, 0.2);
  const voice = w.add('A1', 2, 1.5, 0.3, 500);
  w.trackById('A2').duck = { under: 'A1', by: 12, back: 200 };
  w.stripMeters.begin();
  read(w.mixedEdit(0, w.stripMeters), 6);
  const music = (t) => w.stripMeters.peak('A2', t, 0.1)[0];
  near(music(1.9), 0.2);
  near(music(3), 0.2 / 4, 0.004);
  near(music(5.8), 0.2, 0.004);
  // A track that isn't there any more, or is muted, asks for nothing.
  w.trackById(voice.track).mute = true;
  assert.ok(loudest(read(w.mixedEdit(0), 4), 2.5, 3) > 0.19);
});

test('going back and changing one thing sounds as if it had been so all along', () => {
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
    const [straight, again] = [w.mixedEdit(0), w.mixedEdit(0)];
    read(straight, 1);
    read(again, 1);
    const back = again.mark();
    read(again, 0.6);
    assert.strictEqual(again.follow(), false);
    change();
    back();
    assert.ok(again.follow());
    straight.follow();
    near(apart(read(again, 1), read(straight, 1)), 0, 1e-6);
  }
});

test('it waits for a slow file, but in a hurry goes on without it', () => {
  let slow = true;
  const w = open((m) => slow && m.level === 0.3);
  w.add('A1', 0, 3, 0.2);
  w.add('A2', 0, 3, 0.3, 500);
  const edit = w.mixedEdit(0);
  assert.strictEqual(edit.readAudio(9600).length, 0);
  assert.strictEqual(edit.waitingFor.level, 0.3);
  edit.hurry = true;
  near(loudest(read(edit, 0.2, 9600), 0, 0.2), 0.2);
  edit.hurry = slow = false;
  const s = read(edit, 0.5).subarray(2 * 0.1 * RATE); // it was a little ahead
  const w2 = open();
  w2.add('A1', 0, 3, 0.2);
  w2.add('A2', 0, 3, 0.3, 500);
  const right = read(w2.mixedEdit(0), 0.7).subarray(2 * 0.3 * RATE);
  near(apart(s, right), 0, 1e-6);
});

test('a strip can be adjusted like a clip as long as the edit, and is undone with it', () => {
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
  const s = read(w.mixedEdit(0), 4);
  near(loudest(s, 0.1, 0.9), 0.2);
  near(loudest(s, 3.1, 3.9), 0.002, 0.001);
  assert.ok(w.usesMixer(w.TRACKS, { effects: [] }));
  assert.ok(!before.tracks.some((t) => t.effects?.length));
});
