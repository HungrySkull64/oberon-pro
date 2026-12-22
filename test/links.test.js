'use strict';
// Checks that a video with sound goes on as a linked picture and sound pair, and
// that cutting, copying and unlinking keep the pairs right.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Loads the timeline's data scripts into one scope, with the page parts stubbed.
function timeline() {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'timeline', f), 'utf8');
  const stubs = {
    project: { fps: 30 },
    STILL_SECONDS: 5,
    renderTimeline() {},
    programEdited() {},
    checkPlaced() {},
    renderEffects() {},
    setStatusHint() {},
  };
  const code = ['tracks.js', 'timeline.js', 'links.js', 'edits.js'].map(read).join('\n');
  return vm.runInNewContext(
    `${code}\n;({ tl, addClip, splitAt, deleteSelected, linkedClip, toggleLink, timelineChanged, hasPictureAndSound, clipEnd, clipsToCut })`,
    stubs,
  );
}

const video = { name: 'talk.mp4', kind: 'video', info: { video: {}, audio: {}, duration: 10 } };
const song = { name: 'song.mp3', kind: 'audio', info: { audio: {}, duration: 10 } };
const pairOf = (t, c) => [c.track, t.linkedClip(c) && t.linkedClip(c).track];

test('a video with sound lands as a linked picture on V1 and sound on A1', () => {
  const t = timeline();
  const pic = t.addClip(video, 'V1', 0);
  assert.strictEqual(t.tl.clips.length, 2);
  assert.deepStrictEqual(pairOf(t, pic), ['V1', 'A1']);
  assert.strictEqual(pic.use, 'video');
  assert.strictEqual(t.linkedClip(pic).use, 'audio');
  assert.strictEqual(t.tl.selected.size, 2);
  const up = t.addClip(video, 'V2', 20);
  assert.deepStrictEqual(pairOf(t, up), ['V2', 'A2']);
});

test('a song, or a video dropped on an audio track, is one clip', () => {
  const t = timeline();
  t.addClip(song, 'A1', 0);
  const s = t.addClip(video, 'A2', 0);
  assert.strictEqual(t.tl.clips.length, 2);
  assert.strictEqual(s.track, 'A2');
  assert.strictEqual(s.use, 'audio');
  assert.strictEqual(t.linkedClip(s), undefined);
});

test('cutting one half cuts both, and each piece keeps its own partner', () => {
  const t = timeline();
  const pic = t.addClip(video, 'V1', 0);
  t.tl.selected = new Set([pic.id]);
  t.splitAt(4);
  assert.strictEqual(t.tl.clips.length, 4);
  for (const c of t.tl.clips) {
    const p = t.linkedClip(c);
    assert.ok(p, `clip at ${c.start} on ${c.track} has a partner`);
    assert.strictEqual(p.start, c.start);
    assert.notStrictEqual(p.track, c.track);
  }
});

test('unlinking lets the halves go their own way; linking joins them again', () => {
  const t = timeline();
  const pic = t.addClip(video, 'V1', 0);
  t.toggleLink();
  assert.strictEqual(t.linkedClip(pic), undefined);
  t.tl.selected = new Set(t.tl.clips.map((c) => c.id));
  t.toggleLink();
  assert.deepStrictEqual(pairOf(t, pic), ['V1', 'A1']);
});

test('a clip a sliver of a frame long is removed after an edit', () => {
  const t = timeline();
  t.addClip(song, 'A1', 0);
  t.tl.clips.push({ ...t.tl.clips[0], id: 99, start: 10, in: 0, out: 0.0000005 });
  t.timelineChanged();
  assert.strictEqual(t.tl.clips.length, 1);
});

test('deleting a pair and closing the gap keeps the next pair in sync', () => {
  const t = timeline();
  t.addClip(video, 'V1', 0);
  const next = t.addClip(video, 'V1', 10);
  t.addClip(song, 'A2', 0);
  t.tl.selected = new Set(t.tl.clips.filter((c) => c.start === 0 && c.track !== 'A2').map((c) => c.id));
  t.deleteSelected(true);
  assert.strictEqual(next.start, 0);
  assert.strictEqual(t.linkedClip(next).start, 0);
  assert.strictEqual(t.tl.clips.find((c) => c.track === 'A2').start, 0);
});

test('a pasted picture is not paired with a sound somewhere else', () => {
  const t = timeline();
  const pic = t.addClip(video, 'V1', 0);
  t.tl.clips.push({ ...pic, id: 50, start: 20 });
  t.timelineChanged();
  assert.strictEqual(t.linkedClip(pic).track, 'A1');
  assert.strictEqual(t.linkedClip(t.tl.clips.find((c) => c.id === 50)), undefined);
});

test('the Cut tool cuts one layer, a linked pair, or every track', () => {
  const t = timeline();
  const pic = t.addClip(video, 'V1', 0);
  t.addClip(song, 'A2', 0);
  const tracks = (how) => [...t.clipsToCut(pic, 4, how).map((c) => c.track)].sort();
  assert.deepStrictEqual(tracks('one'), ['V1']);
  assert.deepStrictEqual(tracks('linked'), ['A1', 'V1']);
  assert.deepStrictEqual(tracks('all'), ['A1', 'A2', 'V1']);
  t.tl.linked = false;
  assert.deepStrictEqual(tracks('linked'), ['V1']);
  assert.strictEqual(t.clipsToCut(pic, 12, 'all').length, 0);
});
