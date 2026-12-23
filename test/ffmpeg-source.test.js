'use strict';
// Checks which FFmpeg source goes on a release with the builds.
const test = require('node:test');
const assert = require('node:assert');
const { sourceOf } = require('../scripts/ffmpeg-source');

test('the source is the one the build names', () => {
  const repo = 'https://github.com/FFmpeg/FFmpeg';
  const git = `FFmpeg source for this exact version: ${repo}/tree/cd228d5f72\nSource archive: ${repo}/archive/cd228d5f72.tar.gz\n`;
  assert.deepStrictEqual(sourceOf(git), {
    url: `${repo}/archive/cd228d5f72.tar.gz`,
    file: 'FFmpeg-source-cd228d5f72.tar.gz',
  });
  const release = `Source archive: ${repo}/archive/refs/tags/n9.1.tar.gz\n`;
  assert.strictEqual(sourceOf(release).file, 'FFmpeg-source-n9.1.tar.gz');
  assert.throws(() => sourceOf(`FFmpeg source: ${repo}\n`), /No FFmpeg source/);
});
