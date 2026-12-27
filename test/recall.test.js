'use strict';
// Hearing a changed setting at once: going back in a clip's sound (playback/recall.js)
// and making what is queued again (playback/sound-queue.js).
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');
const files = require('./effect-files');
const { mixerFiles } = require('./mixer-files');

const RATE = 48000;
const PIECE = RATE / 4;

// An engine player of a tone that rises and falls a little, 20 seconds long.
function player() {
  let at = 0;
  return {
    start: (t) => (at = Math.round(t * RATE)),
    readAudio(most) {
      const s = new Float32Array(2 * Math.min(most >> 1, 20 * RATE - at));
      for (let i = 0; i < s.length; i += 2, at++)
        s[i] = s[i + 1] = 0.3 * Math.sin(at / 20) * (1 + 0.2 * Math.sin(at / 9000));
      return s;
    },
    ended: () => at >= 20 * RATE,
    stop: () => {},
  };
}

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
    [
      ...files,
      ...['pace', 'clips', 'recall', 'heard-sound', 'sound', 'sound-queue'].map((f) => `playback/${f}.js`),
      ...mixerFiles,
      ...['song-shape', 'blend-math', 'mixes', 'stretch'].map((f) => `sound/${f}.js`),
    ],
    ['tl', 'TRACKS', 'setPace', 'makeEffect', 'openHeardSound', 'progPump'],
    {
      ...{ AUDIO_RATE: RATE, AUDIO_AHEAD: 0.5, PREROLL: 0.6, preroll: () => 0.6, project: { fps: 30, volume: 0 } },
      ...{ structuredClone, makePlayer: player, audioCtx: out.ctx, scheduleSamples: out.schedule },
      ...{ prog: { sound: null, sources: [], gain: {}, origin: 0, clockStart: 0 }, performance: clock },
    },
  );
  clock.now = () => 1000 * out.ctx.currentTime;
  const m = { path: 'a', kind: 'audio', info: { audio: {}, duration: 20 } };
  const c = { id: 1, m, track: 'A1', start: 0, in: 0, out: 20, effects: [], tin: 0, tout: 0 };
  w.tl.clips = [c];
  // Plays from second a to b, as the window does.
  const play = (a, b) => {
    for (let t = a; t < b; t += 1 / 60) {
      out.ctx.currentTime = t;
      w.progPump(t);
    }
  };
  return { w, c, play, heard: out.heard };
}

const read = (sound, pieces) => Array.from({ length: pieces }, () => [...sound.readAudio(PIECE)]).flat();
const echo = (w, params) => w.makeEffect('echo', params);

test('going back gives the same sound again, echoes, late effects and all', () => {
  const { w, c } = open();
  for (const speed of [1, 1.5]) {
    c.speed = speed;
    c.effects = [echo(w), w.makeEffect('denoise')];
    const sound = w.openHeardSound(c, 0);
    read(sound, 5);
    const back = sound.mark();
    const once = read(sound, 4);
    back();
    assert.deepStrictEqual(read(sound, 4), once);
  }
});

test('going back forgets the effects added since', () => {
  const { w, c } = open();
  const [straight, again] = [w.openHeardSound(c, 0), w.openHeardSound(c, 0)];
  read(straight, 1);
  read(again, 1);
  const back = again.mark();
  c.effects = [echo(w)];
  read(again, 3);
  back();
  assert.deepStrictEqual(read(again, 3), read(straight, 3));
});

test('a setting changed after going back sounds as if it had been changed there', () => {
  const { w, c } = open();
  const [before, after] = [[echo(w, { mix: 20 })], [echo(w, { mix: 70 })]];
  after[0].id = before[0].id;
  c.effects = before;
  const [straight, again] = [w.openHeardSound(c, 0), w.openHeardSound(c, 0)];
  read(straight, 4);
  read(again, 4);
  const back = again.mark();
  read(again, 3);
  c.effects = after;
  back();
  assert.deepStrictEqual(read(again, 3), read(straight, 3));
});

test('a change is heard at once, without a gap or a jump, and again and again', () => {
  for (const speed of [1, 2]) {
    const { w, c, play, heard } = open();
    w.setPace(speed);
    const volume = w.makeEffect('volume');
    const louder = (level) => (c.effects = [{ ...volume, params: { level } }]);
    louder(0);
    play(0, 1);
    louder(-20);
    play(1, 1.05);
    louder(-60);
    play(1.05, 1.6);
    const loudest = (a, b) => {
      let most = 0;
      for (let i = Math.round(a * RATE); i < b * RATE; i++) most = Math.max(most, Math.abs(heard(i / RATE)));
      return most;
    };
    assert.ok(loudest(0.9, 1) > 0.1);
    const quiet = loudest(1.04, 1.06);
    assert.ok(quiet > 0.005 && quiet < 0.07, `${quiet} at ${speed}×`);
    assert.ok(loudest(1.1, 1.6) < 0.002);
    let jump = 0;
    for (let i = 0.9 * RATE; i < 1.5 * RATE; i++)
      jump = Math.max(jump, Math.abs(heard((i + 1) / RATE) - heard(i / RATE)));
    assert.ok(jump < 0.035, `jumps by ${jump}`);
  }
});

test('a muted track goes quiet at once, and comes back', () => {
  const { w, play, heard } = open();
  const track = w.TRACKS.find((t) => t.id === 'A1');
  const loud = (t) => Math.max(...Array.from({ length: 400 }, (_, i) => Math.abs(heard(t + i / RATE))));
  play(0, 1);
  track.mute = true;
  play(1, 1.5);
  assert.ok(loud(0.98) > 0.1);
  assert.strictEqual(loud(1.04), 0);
  track.mute = false;
  play(1.5, 2);
  assert.ok(loud(1.62) > 0.05);
});
