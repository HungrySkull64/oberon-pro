'use strict';
// Checks which FFmpeg source goes on a release with the builds.
const test = require('node:test');
const assert = require('node:assert');
const { sourcesOf } = require('../scripts/ffmpeg-source');

test('the source is the one the build names', () => {
  const repo = 'https://github.com/FFmpeg/FFmpeg';
  const git = `FFmpeg source for this exact version: ${repo}/tree/cd228d5f72\nSource archive: ${repo}/archive/cd228d5f72.tar.gz\n`;
  const source = { url: `${repo}/archive/cd228d5f72.tar.gz`, file: 'FFmpeg-source-cd228d5f72.tar.gz' };
  assert.deepStrictEqual(sourcesOf(git), [source]);
  const scripts = 'https://github.com/yt-dlp/FFmpeg-Builds/archive/26f41ff99b.tar.gz';
  assert.deepStrictEqual(sourcesOf(`${git}Build scripts archive: ${scripts}\n`), [
    source,
    { url: scripts, file: 'FFmpeg-build-scripts-26f41ff99b.tar.gz' },
  ]);
  const release = `Source archive: ${repo}/archive/refs/tags/n9.1.tar.gz\n`;
  assert.strictEqual(sourcesOf(release)[0].file, 'FFmpeg-source-n9.1.tar.gz');
  assert.throws(() => sourcesOf(`FFmpeg source: ${repo}\n`), /No FFmpeg source/);
});
