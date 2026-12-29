'use strict';
// What is said when a file ended too soon in an export (src/app/export/broken-off.js).
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const open = () => load('export/broken-off.js', ['notePictureEnd', 'brokenOffText'], { clockText: (t) => `0:${t}` });
const ending = (end) => ({ pictureEnd: () => end });

test('says nothing when files are whole, or a little shorter than their sound', () => {
  const w = open();
  w.notePictureEnd({ name: 'a.mp4' }, ending(null), 90);
  w.notePictureEnd({ name: 'b.mp4' }, ending(10), 10.9);
  w.notePictureEnd({ name: 'a sequence' }, {}, 50);
  assert.strictEqual(w.brokenOffText(), '');
});

test('names the files that ended too soon, once', () => {
  const w = open();
  for (const s of [11.5, 12, 13]) w.notePictureEnd({ name: 'b.mp4' }, ending(10), s);
  assert.match(w.brokenOffText(), /^b\.mp4 has no more picture after 0:10, .*\nWas it copied completely\?$/);
  for (const n of [1, 2, 3, 4]) w.notePictureEnd({ name: `${n}.mp4` }, ending(5), 9);
  assert.match(w.brokenOffText(), /So do 2 more/);
});
