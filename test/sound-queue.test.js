'use strict';
// Hearing a changed setting at once: going back in the edit's sound (mixer/desk.js) and making
// what is queued again (playback/sound-queue.js).
const test = require('node:test');
const assert = require('node:assert');
const { RATE, scripts, soundOf, hear, pause } = require('./edit-sound');
const { load } = require('./window-script');

// A tone that rises and falls a little.
const song = soundOf(20, (n) => 0.3 * Math.sin(n / 20) * (1 + 0.2 * Math.sin(n / 9000)));

// The speakers: sources with when they play, and their volume as set over time.
function speakers() {
  const sources = [];
  const createGain = () => {
    const set = [];
    const gain = {
      setValueAtTime: (v, t) => set.push([t, v]),
      linearRampToValueAtTime: (v, t) => set.push([t, v]),
    };
    return { set, gain, connect: () => {} };
  };
  const schedule = (s, frames, when, out) => {
    const source = {
      s,
      when,
      until: when + frames / RATE,
      out,
      stop: (t) => (source.until = Math.min(source.until, t)),
    };
    sources.push(source);
    return source;
  };
  const volume = ({ set }, t) => {
    const i = set.findIndex((x) => x[0] > t);
    if (i < 0) return set.length ? set.at(-1)[1] : 1;
    if (!i) return set[0][1];
    const [[t0, a], [t1, b]] = [set[i - 1], set[i]];
    return a + ((b - a) * (t - t0)) / (t1 - t0);
  };
  const heard = (t) =>
    sources
      .filter((x) => t >= x.when - 1e-9 && t < x.until - 1e-9)
      .reduce((sum, x) => sum + x.s[2 * Math.round((t - x.when) * RATE)] * volume(x.out, t), 0);
  return { ctx: { currentTime: 0, createGain }, schedule, heard };
}

function open() {
  const out = speakers();
  const clock = { now: 0 };
  const w = load(
    [...scripts, 'playback/sound-queue.js'],
    ['tl', 'TRACKS', 'setPace', 'makeEffect', 'mixedEdit', 'progPump'],
    {
      ...{ AUDIO_RATE: RATE, AUDIO_AHEAD: 0.5, PREROLL: 0.6, preroll: () => 0.6, project: { fps: 30, volume: 0 } },
      lookForGone: () => {},
      ...{ audioCtx: out.ctx, scheduleSamples: out.schedule },
      ...{ prog: { sound: null, sources: [], gain: {}, origin: 0, clockStart: 0 }, performance: clock },
    },
  );
  clock.now = () => 1000 * out.ctx.currentTime;
  const c = { id: 1, m: song, track: 'A1', start: 0, in: 0, out: 20, effects: [], tin: 0, tout: 0 };
  w.tl.clips = [c];
  // Plays from second a to b, as the window does, with the mixer at work meanwhile.
  const play = async (a, b) => {
    for (let t = a; t < b; t += 1 / 60) {
      out.ctx.currentTime = t;
      w.progPump(t);
      for (let i = 0; i < 5; i++) await pause();
    }
  };
  return { w, c, play, heard: out.heard };
}

const echo = (w, params) => w.makeEffect('echo', params);

test('going back gives the same sound again, echoes, late effects and all', async () => {
  const { w, c } = open();
  for (const speed of [1, 1.5]) {
    c.speed = speed;
    c.effects = [echo(w), w.makeEffect('denoise')];
    const sound = w.mixedEdit(0, { back: 2 });
    await hear(sound, 0.6);
    const back = sound.mark();
    const once = await hear(sound, 0.5);
    back();
    assert.deepStrictEqual(await hear(sound, 0.5), once);
    sound.stop();
  }
});

test('going back forgets the effects added since', async () => {
  const { w, c } = open();
  const [straight, again] = [0, 1].map(() => w.mixedEdit(0, { back: 1 }));
  await hear(straight, 0.3);
  await hear(again, 0.3);
  const back = again.mark();
  c.effects = [echo(w)];
  again.follow();
  await hear(again, 0.5);
  c.effects = [];
  back();
  assert.deepStrictEqual(await hear(again, 0.4), await hear(straight, 0.4));
});

test('a change is heard at once, without a gap or a jump, and again and again', async () => {
  for (const speed of [1, 2]) {
    const { w, c, play, heard } = open();
    w.setPace(speed);
    const volume = w.makeEffect('volume');
    const louder = (level) => (c.effects = [{ ...volume, params: { level } }]);
    louder(0);
    await play(0, 1);
    louder(-20);
    await play(1, 1.05);
    louder(-60);
    await play(1.05, 1.6);
    const loudest = (a, b) => {
      let most = 0;
      for (let i = Math.round(a * RATE); i < b * RATE; i++) most = Math.max(most, Math.abs(heard(i / RATE)));
      return most;
    };
    assert.ok(loudest(0.9, 1) > 0.1);
    const quiet = loudest(1.055, 1.075);
    assert.ok(quiet > 0.005 && quiet < 0.07, `${quiet} at ${speed}×`);
    assert.ok(loudest(1.1, 1.6) < 0.002);
    let jump = 0;
    for (let i = 0.9 * RATE; i < 1.5 * RATE; i++)
      jump = Math.max(jump, Math.abs(heard((i + 1) / RATE) - heard(i / RATE)));
    assert.ok(jump < 0.035, `jumps by ${jump}`);
  }
});

test('a muted track goes quiet at once, and comes back', async () => {
  const { w, play, heard } = open();
  const track = w.TRACKS.find((t) => t.id === 'A1');
  const loud = (t) => Math.max(...Array.from({ length: 400 }, (_, i) => Math.abs(heard(t + i / RATE))));
  await play(0, 1);
  track.mute = true;
  await play(1, 1.5);
  assert.ok(loud(0.98) > 0.1);
  assert.strictEqual(loud(1.06), 0);
  track.mute = false;
  await play(1.5, 2);
  assert.ok(loud(1.62) > 0.05);
});
