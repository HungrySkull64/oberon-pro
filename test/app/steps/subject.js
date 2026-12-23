'use strict';
// Isolating a subject: picking it on the picture and following it through a short clip.
const assert = require('node:assert');
const path = require('node:path');
const { makeBallVideo } = require('../../ball-video');
const { namelessControls } = require('./names');
const { row } = require('./places');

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
  return !go.hidden && !go.disabled && go.textContent.startsWith(label);
};
const isPressed = (page, id) => page.getAttribute(id, 'aria-pressed').then((v) => v === 'true');

module.exports = [
  [
    'isolate from the bar: pick a ball, and take it away again with Alt',
    async ({ page, dir, click, doubleClick, key, wait }) => {
      const file = path.join(dir, 'ball.mp4');
      makeBallVideo(file);
      await page.evaluate((f) => window.__wavecut.addMedia([f]), file);
      await wait(() => window.__wavecut.media.some((m) => m.name === 'ball.mp4' && m.info && m.thumb));
      await doubleClick(row('ball.mp4'));
      await click('.tl-clip:has-text("ball.mp4")');
      await click('#t-isolate');
      await click('.menu >> text=A person or a thing');
      await wait(() => !document.getElementById('subject').hidden);
      await page.waitForTimeout(500);
      await clickPicture(page, 0.25, 0.5);
      await wait(isReady, 'Follow through the clip');
      assert.ok(await isPressed(page, '#su-add'));
      await page.keyboard.down('Alt');
      assert.ok(await isPressed(page, '#su-away'), 'Alt takes away');
      await clickPicture(page, 0.25, 0.5);
      await wait(() => document.getElementById('su-go').hidden);
      await page.keyboard.up('Alt');
      assert.ok(await isPressed(page, '#su-add'));
      await key('Control+z');
      await wait(isReady, 'Follow through the clip');
    },
  ],
  [
    'paint with the brush, undo that, and follow with Enter',
    async ({ page, key, wait }) => {
      await key('b');
      assert.ok(await isPressed(page, '#su-brush'));
      assert.deepStrictEqual(await namelessControls(page), []);
      const before = await page.locator('#su-go').boundingBox();
      await clickPicture(page, 0.8, 0.5);
      await wait((x) => document.getElementById('su-go').getBoundingClientRect().x > x + 20, before.x);
      await key('Control+z');
      await key('Enter');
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
    'keep what is inside a shape, then inside text',
    async ({ page, click, key }) => {
      const corner = async () => (await colorAt(page, 0.05, 0.1)).reduce((a, b) => a + b);
      await click('.tl-clip:has-text("ball.mp4")');
      await key('Control+z'); // the subject
      assert.ok((await corner()) > 60, 'all of the picture shows');
      for (const shape of ['Circle', 'Heart']) {
        await click('#t-isolate');
        await click(`.menu >> text=${shape}`);
      }
      assert.strictEqual(await page.locator('.fx-card:has-text("Cut to a shape")').count(), 1);
      assert.ok((await corner()) < 60, 'outside the heart');
      await key('Control+z');
      await key('Control+z');
      await click('#t-isolate');
      await click('.menu >> text=What is inside text');
      await page.keyboard.type('HI');
      assert.ok((await corner()) < 60, 'outside the letters');
      await page.evaluate(() => document.activeElement.blur());
      await key('Delete');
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
