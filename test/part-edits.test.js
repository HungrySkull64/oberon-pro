'use strict';
// Checks edits to a part of a track's sound.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const level = { key: 'level', type: 'number', v: 0, min: -60, max: 15 };
function page() {
  const nothing = () => {};
  return load(
    [
      'timeline/tracks.js',
      'timeline/timeline.js',
      'timeline/links.js',
      'timeline/edits.js',
      'playback/clips.js',
      'fx/params.js',
      'fx/clip-effects.js',
      'fx/keys.js',
      'fx/clip-pair.js',
      'sound/volume-line.js',
      'sound/part-edits.js',
    ],
    [
      'tl',
      'addClip',
      'takeOutPart',
      'keepOnlyPart',
      'fadePart',
      'changePartVolume',
      'silentPart',
      'volumeAt',
      'dbToFull',
      'takeOutPauses',
      'linkedClip',
      'clipEnd',
      'splitAt',
      'softCut',
    ],
    {
      project: { fps: 30 },
      STILL_SECONDS: 5,
      WAVE_PER_SECOND: 100,
      EFFECT_BY_TYPE: new Map([['volume', { type: 'volume', kind: 'audio', params: [level] }]]),
      effectParam: () => level,
      dbGain: (db) => Math.pow(10, db / 20),
      renderTimeline: nothing,
      programEdited: nothing,
      checkPlaced: nothing,
      useSettings: nothing,
      renderEffects: nothing,
      setStatusHint: nothing,
    },
  );
}
const song = { name: 'song.mp3', kind: 'audio', info: { audio: {}, duration: 20 } };
const talk = { name: 'talk.mp4', kind: 'video', info: { video: {}, audio: {}, duration: 20 } };
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-6, `${why || ''} ${a}, not ${b}`);
const onTrack = (t, track) => t.tl.clips.filter((c) => c.track === track).sort((a, b) => a.start - b.start);

test('taking a part out closes up, and keeps the music in time', () => {
  const t = page();
  t.addClip(song, 'A1', 0);
  t.takeOutPart('A1', 4, 5.875, true); // four beats at 128: not a whole number of frames
  const [a, b] = onTrack(t, 'A1');
  near(t.clipEnd(a), 4);
  near(b.start, 4);
  near(b.in - a.out, 1.875, 'the sound skipped');
});

test('taking a part out of a linked sound cuts its picture too', () => {
  const t = page();
  t.addClip(talk, 'V1', 0);
  t.addClip(song, 'A2', 0);
  t.takeOutPart('A1', 5, 8, true);
  const [pictures, sounds] = [onTrack(t, 'V1'), onTrack(t, 'A1')];
  assert.deepStrictEqual([pictures.length, sounds.length, onTrack(t, 'A2').length], [2, 2, 1]);
  pictures.forEach((p, i) => {
    assert.strictEqual(t.linkedClip(p), sounds[i]);
    near(p.start, sounds[i].start);
    near(p.in, sounds[i].in);
  });
  near(pictures[1].start, 5);
  near(pictures[1].in, 8);
});

test('without closing up, a gap is left', () => {
  const t = page();
  t.addClip(song, 'A1', 0);
  t.takeOutPart('A1', 5, 8, false);
  near(onTrack(t, 'A1')[1].start, 8);
});

test('keeping only a part trims the clip in place', () => {
  const t = page();
  const c = t.addClip(song, 'A1', 2);
  t.keepOnlyPart('A1', 5, 9);
  assert.deepStrictEqual(
    [c.start, c.in, c.out].map((x) => +x.toFixed(6)),
    [5, 3, 7],
  );
});

test('fades at the ends are the clip’s own, others go on the volume line', () => {
  const t = page();
  const c = t.addClip(song, 'A1', 0);
  t.fadePart('A1', 0, 2, 'in');
  t.fadePart('A1', 17, 20, 'out');
  near(c.tin, 2);
  near(c.tout, 3);
  assert.strictEqual(c.effects.length, 0);
  t.fadePart('A1', 8, 9, 'out');
  assert.ok(t.volumeAt(c.effects, 9) < -50);
});

test('volume changes reach every clip in the part, in its own time', () => {
  const t = page();
  const a = t.addClip(song, 'A1', 0, 0, 5);
  const b = t.addClip(song, 'A1', 5, 10, 15);
  t.changePartVolume('A1', 4, 6, t.silentPart);
  near(t.volumeAt(a.effects, 4.5), -60);
  near(t.volumeAt(a.effects, 3), 0);
  near(t.volumeAt(b.effects, 10.5), -60);
  near(t.volumeAt(b.effects, 12), 0);
});

test('a bare cut is softened, a clip that carries on is not', () => {
  const t = page();
  t.addClip(song, 'A1', 0);
  t.tl.selected.clear();
  t.splitAt(4);
  const [a, b] = onTrack(t, 'A1');
  assert.strictEqual(t.softCut(a, 3.9999), 1);
  assert.strictEqual(t.softCut(b, 4), 1);
  t.takeOutPart('A1', 4, 6, true);
  const after = onTrack(t, 'A1')[1];
  assert.strictEqual(t.softCut(after, 4), 0);
  assert.ok(t.softCut(a, 3.999) < 0.4);
  assert.strictEqual(t.softCut(after, 4.1), 1);
  assert.strictEqual(t.softCut(a, 0), 1, 'the file starts by itself');
  assert.strictEqual(t.softCut(after, t.clipEnd(after) - 0.0001), 1, 'and ends by itself');
});

test('pauses go, and the loudest point is found', () => {
  const t = page();
  const peaks = Array.from({ length: 2000 }, (_, i) =>
    (i >= 500 && i < 700) || (i >= 1200 && i < 1300) ? 0.001 : 0.5,
  );
  t.addClip({ ...talk, peaks }, 'V1', 0);
  const { count, seconds } = t.takeOutPauses('A1', 0, 20);
  assert.strictEqual(count, 2);
  assert.ok(Math.abs(seconds - 2.52) < 0.07, `${seconds} s went`);
  assert.strictEqual(onTrack(t, 'V1').length, 3);
  assert.ok(Math.abs(t.dbToFull('A1', 0, 5) - 5.02) < 0.01);
  assert.strictEqual(t.dbToFull('A3', 0, 5), null);
});
