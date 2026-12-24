'use strict';
// Which FFmpeg may ship, and what is said about ours (scripts/ffmpeg-recipe.js).
const test = require('node:test');
const assert = require('node:assert');
const { FFMPEG, TOOLS, forbidden, sourceText } = require('../scripts/ffmpeg-recipe');
const { sourcesOf } = require('../scripts/ffmpeg-source');

test('an FFmpeg that unlocks DVDs or may not be shared never ships', () => {
  const program = (text) => Buffer.from(`\0\x01${text}\0`);
  assert.strictEqual(forbidden(program('--enable-gpl --disable-libdvdread')), null);
  assert.match(forbidden(program('--enable-gpl\0DVDCSS_METHOD\0libdvdcss')), /DVDs/);
  assert.match(forbidden(program('--enable-gpl --enable-nonfree')), /forbids sharing/);
  assert.match(forbidden(program('--enable-version3')), /GPL/);
});

test('our FFmpeg says where all of its source is', () => {
  const files = sourcesOf(sourceText('linux')).map((s) => s.file);
  assert.deepStrictEqual(files, [
    `FFmpeg-source-${FFMPEG.commit}.tar.gz`,
    `FFmpeg-build-scripts-${TOOLS.commit}.tar.gz`,
  ]);
});
