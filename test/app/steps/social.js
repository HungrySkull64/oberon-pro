'use strict';
// A few clips made into a social clip.
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { ffmpegPath } = require('../../../src/main/ffmpeg');
const { namelessControls } = require('./names');
const { row } = require('./places');

const CLIPS = { 'tall.mp4': '270x480', 'wide.mp4': '480x270' };

function makeClip(file, size) {
  const picture = `testsrc2=s=${size}:r=30:d=3`;
  const args = ['-f', 'lavfi', '-i', picture, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', file];
  execFileSync(ffmpegPath(), ['-v', 'error', '-y', ...args]);
}

const ready = (wait) =>
  wait(() => !document.getElementById('so-go').disabled && document.getElementById('so-doing').hidden);

// Until the preview in the window shows a picture of many colors.
const pictureShown = (wait) =>
  wait(() => {
    const c = document.getElementById('so-picture');
    const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    return new Set(Array.from({ length: 500 }, (_, i) => data[i * 4 * 97])).size > 20;
  });

// Which clips lie on the track of this name, and until when.
const onTrack = (page, name) =>
  page.evaluate((n) => {
    const { TRACKS, tl } = window.__wavecut;
    const clips = tl.clips.filter((c) => c.track === TRACKS.find((t) => t.name === n)?.id);
    return { clips: clips.length, end: Math.max(...clips.map((c) => c.start + c.out - c.in)) };
  }, name);

module.exports = [
  [
    'two clips for a social clip',
    async ({ page, dir, wait }) => {
      const files = Object.keys(CLIPS).map((name) => path.join(dir, name));
      files.forEach((file) => makeClip(file, CLIPS[path.basename(file)]));
      await page.evaluate((f) => window.__wavecut.addMedia(f), files);
      await wait(() => window.__wavecut.media.filter((m) => /^(tall|wide)/.test(m.name) && m.thumb).length === 2);
    },
  ],
  [
    'look at one, and change your mind',
    async ({ page, click, key, wait }) => {
      await click(row('tall.mp4'));
      await click(row('wide.mp4'), { modifiers: ['Control'] });
      await key('Shift+c');
      await ready(wait);
      assert.deepStrictEqual(await namelessControls(page), []);
      assert.strictEqual(await page.locator('.so-clip[aria-pressed=true]').count(), 2);
      await pictureShown(wait);
      await key('Escape');
      assert.ok(await page.locator('#social').isHidden());
    },
  ],
  [
    'make one, look at it and delete it',
    async (user) => {
      const { page, click, choose, key, wait, answer } = user;
      const before = await page.evaluate(() => window.__wavecut.stage.now.name);
      await click('#bin-sequence-more');
      assert.deepStrictEqual(await namelessControls(page), []);
      await click('.menu-item:has-text("New social media clip")');
      await choose('#so-shape', '4:5');
      await page.fill('#so-words', 'Look at this\nAnd this');
      await click('[data-style=clean]');
      await ready(wait);
      await click('#so-go');
      await wait(() => window.__wavecut.stage.now.name === 'Social media clip');
      const shots = await onTrack(page, 'Clips');
      const words = await onTrack(page, 'Words');
      assert.ok(shots.clips >= 2 && shots.end > 4 && shots.end <= 6.1, JSON.stringify(shots));
      assert.strictEqual(words.clips, 2);
      await wait(() => !window.__wavecut.watching.list.length);
      await click(`.seq-tab:has-text("${before}") .seq-name`);
      await wait((n) => window.__wavecut.stage.now.name === n, before);
      await answer({ button: 0 });
      await click(row('Social media clip'), { button: 'right' });
      await click('.menu-item:has-text("Delete")');
      await wait(() => window.__wavecut.sequences.every((s) => s.name !== 'Social media clip'));
      for (const name of Object.keys(CLIPS)) {
        await click(row(name));
        await key('Delete');
      }
      await key('Escape');
      await key('Home');
      assert.ok(await page.evaluate(() => window.__wavecut.media.every((m) => !/^(tall|wide)/.test(m.name))));
    },
  ],
];
