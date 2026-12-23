'use strict';
// A heavy video gets a lighter copy for the preview, which can be deleted again.
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { ffmpegPath } = require('../../../src/main/ffmpeg');
const { row } = require('./places');

let copy = null; // the copy's path

module.exports = [
  [
    'a heavy video gets a lighter copy',
    async ({ page, dir, doubleClick, wait }) => {
      const file = path.join(dir, 'heavy.mp4');
      const picture = 'color=red:s=2560x1440:r=60:d=1';
      execFileSync(ffmpegPath(), ['-v', 'error', '-f', 'lavfi', '-i', picture, '-preset', 'ultrafast', file]);
      await page.evaluate((f) => window.__wavecut.addMedia([f]), file);
      const heavy = () => window.__wavecut.media.find((m) => m.name === 'heavy.mp4');
      await wait(() => window.__wavecut.media.find((m) => m.name === 'heavy.mp4').light?.file);
      copy = (await page.evaluate(heavy)).light.file;
      assert.ok(fs.statSync(copy).size > 0);
      await doubleClick(row('heavy.mp4'));
      const red = () => {
        const c = document.getElementById('canvas');
        const [r, g] = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data;
        return r > 230 && g < 20;
      };
      await wait(red);
    },
  ],
  [
    'delete the lighter copies',
    async ({ page, click, wait }) => {
      await click('#v-quality');
      await click('.menu-item:has-text("Delete lighter copies")');
      await wait(() => window.__wavecut.media.every((m) => !m.light));
      for (let i = 0; i < 50 && fs.existsSync(copy); i++) await page.waitForTimeout(100);
      assert.ok(!fs.existsSync(copy));
    },
  ],
  [
    'use lighter copies again',
    async ({ click }) => {
      await click('#v-quality');
      await click('.menu-item:has-text("Lighter copies of heavy videos")');
    },
  ],
  [
    'remove the heavy video',
    async ({ click, key }) => {
      await click('.tl-clip:has-text("heavy.mp4")');
      await key('Delete');
      await click(row('heavy.mp4'));
      await key('Delete');
      await key('Escape');
      await key('Home');
    },
  ],
];
