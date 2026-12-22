'use strict';
// Isolating a subject: picking it on the picture and following it through a short clip.
const assert = require('node:assert');
const path = require('node:path');
const { makeBallVideo } = require('../../ball-video');
const { effect, row } = require('./places');

// The color shown at a place on the preview, 0 to 1 across and down.
const colorAt = (page, x, y) =>
  page.evaluate(
    async ([px, py]) => {
      await new Promise((r) => {
        setTimeout(r, 500); // the exact frame
      });
      const c = document.getElementById('canvas');
      return [
        ...c
          .getContext('2d')
          .getImageData(px * c.width, py * c.height, 1, 1)
          .data.slice(0, 3),
      ];
    },
    [x, y],
  );

async function clickPicture(page, x, y) {
  const box = await page.locator('#su-canvas').boundingBox();
  await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
}

const isReady = (label) => {
  const go = document.getElementById('su-go');
  return !go.disabled && go.textContent === label;
};

module.exports = [
  [
    'isolate a ball',
    async ({ page, dir, click, doubleClick, wait }) => {
      const file = path.join(dir, 'ball.mp4');
      makeBallVideo(file);
      await page.evaluate((f) => window.__wavecut.addMedia([f]), file);
      await wait(() => window.__wavecut.media.some((m) => m.name === 'ball.mp4' && m.info && m.thumb));
      await doubleClick(row('ball.mp4'));
      await click('.tl-clip:has-text("ball.mp4")');
      await page.fill('.lib-find', 'isolate');
      await doubleClick(effect('Isolate'));
      await page.fill('.lib-find', '');
      await wait(() => !document.getElementById('subject').hidden);
      await page.waitForTimeout(500);
      await clickPicture(page, 0.25, 0.5);
      await wait(isReady, 'Follow through the clip');
      await click('#su-go');
      await wait(() => document.getElementById('subject').hidden);
    },
  ],
  [
    'the ball stays, wherever it goes, and what is around it does not',
    async ({ page, key }) => {
      const isBall = ([r, g, b]) => r > 180 && b < 90 && g < 190;
      assert.ok(isBall(await colorAt(page, 0.25, 0.5)), 'at the start');
      for (let i = 0; i < 5; i++) await key('ArrowRight');
      assert.ok(isBall(await colorAt(page, 0.44, 0.5)), 'at the end');
      const [r, g, b] = await colorAt(page, 0.17, 0.5);
      assert.ok(r + g + b < 60, `where it was: ${[r, g, b]}`);
    },
  ],
  [
    'remove the ball',
    async ({ page, click, key }) => {
      await click('.tl-clip:has-text("ball.mp4")');
      await key('Delete');
      await click(row('ball.mp4'));
      await key('Delete');
      await key('Escape');
      await key('Home');
      const left = await page.evaluate(() => {
        const { media, tl } = window.__wavecut;
        return [...media, ...tl.clips.map((c) => c.m)].filter((m) => m.name === 'ball.mp4').length;
      });
      assert.strictEqual(left, 0);
    },
  ],
];
