'use strict';
// The tracks as data: starting set, adding and removing, heights, and which
// tracks are heard, shown and locked.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const nothing = () => {};
function tracks() {
  const window = {
    project: { fps: 30 },
    STILL_SECONDS: 5,
    renderTimeline: nothing,
    programEdited: nothing,
    checkPlaced: nothing,
    useSettings: nothing,
    renderEffects: nothing,
    setStatusHint: nothing,
  };
  const names = [
    ...['TRACKS', 'tl', 'addTrack', 'removeTrack', 'setTracks', 'setTrackHeight', 'soundTrackFor', 'trackOnTop'],
    ...[
      'trackHeard',
      'trackLocked',
      'baseTrack',
      'addClip',
      'commit',
      'undo',
      'MAX_TRACKS',
      'TRACK_HEIGHT',
      'sharedHeights',
    ],
  ];
  return load(['timeline/tracks.js', 'timeline/timeline.js', 'timeline/links.js', 'timeline/edits.js'], names, window);
}
const ids = (t) => plain(t.TRACKS.map((x) => x.id));
const song = { name: 'song.mp3', kind: 'audio', info: { audio: {}, duration: 10 } };

test('there are three of each to start, pictures above sound', () => {
  assert.deepStrictEqual(ids(tracks()), ['V3', 'V2', 'V1', 'A1', 'A2', 'A3']);
});

test('tracks can be added up to thirty of each, and empty ones removed', () => {
  const t = tracks();
  while (t.addTrack('video'));
  assert.strictEqual(t.TRACKS.filter((x) => x.kind === 'video').length, t.MAX_TRACKS);
  assert.strictEqual(t.TRACKS[0].id, 'V30');
  assert.strictEqual(t.removeTrack('V30'), null);
  t.addClip(song, 'A3', 0);
  assert.match(t.removeTrack('A3'), /has clips/);
  assert.strictEqual(t.removeTrack('A2'), null);
  assert.strictEqual(t.removeTrack('A1'), null);
  assert.match(t.removeTrack('A3'), /has clips|at least one/);
});

test('heights stay within limits', () => {
  const t = tracks();
  t.setTrackHeight('V1', 5);
  t.setTrackHeight('A1', 5000);
  assert.strictEqual(t.TRACKS.find((x) => x.id === 'V1').h, t.TRACK_HEIGHT.min);
  assert.strictEqual(t.TRACKS.find((x) => x.id === 'A1').h, t.TRACK_HEIGHT.max);
});

test('mute and solo decide what is heard; a locked track takes no new clips', () => {
  const t = tracks();
  const a = (id) => t.TRACKS.find((x) => x.id === id);
  a('A2').mute = true;
  assert.deepStrictEqual([t.trackHeard('A1'), t.trackHeard('A2')], [true, false]);
  a('A3').solo = true;
  assert.deepStrictEqual([t.trackHeard('A1'), t.trackHeard('A3')], [false, true]);
  a('A1').lock = true;
  assert.strictEqual(t.addClip(song, 'A1', 0), null);
  assert.strictEqual(t.tl.clips.length, 0);
});

test('undo brings back removed tracks', () => {
  const t = tracks();
  t.commit();
  t.removeTrack('V3');
  t.undo();
  assert.deepStrictEqual(ids(t), ['V3', 'V2', 'V1', 'A1', 'A2', 'A3']);
});

test('sound goes on the audio track with the same number, or the lowest one', () => {
  const t = tracks();
  assert.strictEqual(t.soundTrackFor('V2'), 'A2');
  t.addTrack('video');
  assert.strictEqual(t.soundTrackFor('V4'), 'A3');
  t.removeTrack('V1');
  assert.strictEqual(t.baseTrack('video'), 'V2');
});

test('text and shapes go above everything there, on a new track if need be', () => {
  const t = tracks();
  const clip = { name: 'a.mp4', kind: 'video', info: { duration: 10 } };
  assert.strictEqual(t.trackOnTop(0, 5), 'V2', 'the bottom track is left for the video');
  t.addClip(clip, 'V2', 0);
  assert.strictEqual(t.trackOnTop(0, 5), 'V3');
  assert.strictEqual(t.trackOnTop(10, 15), 'V2');
  t.TRACKS.find((x) => x.id === 'V3').lock = true;
  assert.strictEqual(t.trackOnTop(0, 5), 'V4');
  assert.strictEqual(t.TRACKS[0].id, 'V4');
});

test('the sound tracks fill what room is left, and take it all with the video away', () => {
  const t = tracks();
  const drawn = (...how) => plain([...t.sharedHeights(t.TRACKS, ...how).values()]);
  assert.deepStrictEqual(drawn(300, false), [54, 54, 54, 84, 84, 84], 'too many to fit: as they are');
  assert.deepStrictEqual(drawn(424, false), [54, 54, 54, 88, 87, 87]);
  assert.deepStrictEqual(drawn(300, true), [0, 0, 0, 100, 100, 100]);
  assert.deepStrictEqual(drawn(300, true, 'A1'), [0, 0, 0, 84, 108, 108], 'the one being resized keeps its height');
  t.removeTrack('A3');
  t.removeTrack('A2');
  assert.deepStrictEqual(drawn(300, true, 'A1'), [0, 0, 0, 300]);
});
