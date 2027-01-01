'use strict';
// Isolating a subject, sticking to it and blurring it: picking it on the picture and
// following it through a short clip.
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

// Picks the ball where it is in the first frame, and follows it.
async function followBall({ page, key, wait }) {
  await wait(() => !document.getElementById('subject').hidden);
  await page.waitForTimeout(500);
  await clickPicture(page, 0.25, 0.5);
  await wait(isReady, 'Follow through the clip');
  await key('Enter');
  await wait(() => document.getElementById('subject').hidden);
  const notes = await page.locator('#fx-body .su-note').allTextContents();
  assert.ok(!notes.includes('Not followed through the whole clip'), 'it was followed to the end');
}

// The middle of the frame around a shape, 0 to 1 across the picture.
const shapeAt = (page) =>
  page.evaluate(() => {
    const [shape, picture] = [document.querySelector('.shape-frame'), document.getElementById('canvas')].map((el) =>
      el.getBoundingClientRect(),
    );
    return (shape.x + shape.width / 2 - picture.x) / picture.width;
  });
const moved = (a, b) => Math.abs(a - b) > 0.12 && Math.abs(a - b) < 0.19; // five frames of the ball are 0.156

async function fiveFrames(key, way) {
  for (let i = 0; i < 5; i++) await key(way);
}

module.exports = [
  [
    'isolate from the bar: pick a ball, and take it away again with Alt',
    async ({ page, dir, click, doubleClick, key, wait }) => {
      const file = path.join(dir, 'ball.mp4');
      makeBallVideo(file);
      await page.evaluate((f) => window.__oberon.addMedia([f]), file);
      await wait(() => window.__oberon.media.some((m) => m.name === 'ball.mp4' && m.info && m.thumb));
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
      await fiveFrames(key, 'ArrowRight');
      assert.ok(isBall(await colorAt(page, 0.44, 0.5)), 'at the end');
      const [r, g, b] = await colorAt(page, 0.17, 0.5);
      assert.ok(r + g + b < 60, `where it was: ${[r, g, b]}`);
    },
  ],
  [
    'keep what is inside a shape, then inside text',
    async ({ page, click, key }) => {
      const side = async () => (await colorAt(page, 0.03, 0.5)).reduce((a, b) => a + b);
      await click('.tl-clip:has-text("ball.mp4")');
      await key('Control+z'); // the subject
      assert.ok((await side()) > 60, 'all of the picture shows');
      for (const shape of ['Circle', 'Heart']) {
        await click('#t-isolate');
        await click(`.menu >> text=${shape}`);
      }
      assert.strictEqual(await page.locator('.fx-card:has-text("Cut to a shape")').count(), 1);
      assert.ok((await side()) < 60, 'outside the heart');
      await key('Control+z');
      await key('Control+z');
      await click('#t-isolate');
      await click('.menu >> text=What is inside text');
      await page.keyboard.type('HI');
      assert.ok((await side()) < 60, 'outside the letters');
      await page.evaluate(() => document.activeElement.blur());
      await key('Delete');
    },
  ],
  [
    'stick a shape to the ball, and it goes along',
    async (user) => {
      const { page, click, key } = user;
      await fiveFrames(key, 'ArrowLeft');
      await click('#t-shape');
      await click('.menu >> text=Star');
      const start = await shapeAt(page);
      await click('text=Stick to a subject');
      await followBall(user);
      assert.deepStrictEqual(await namelessControls(page), []);
      assert.ok(Math.abs((await shapeAt(page)) - start) < 0.01, 'it stays where it was put');
      await fiveFrames(key, 'ArrowRight');
      assert.ok(moved(await shapeAt(page), start));
    },
  ],
  [
    'let go of the ball, and it stays there',
    async ({ page, click, key }) => {
      const there = await shapeAt(page);
      await click('text=Let go');
      await fiveFrames(key, 'ArrowLeft');
      assert.ok(Math.abs((await shapeAt(page)) - there) < 0.01);
      await key('Control+z');
      assert.ok(moved(await shapeAt(page), there), 'undone, it goes along again');
      await key('Delete');
    },
  ],
  [
    'blur the ball wherever it goes',
    async (user) => {
      const { page, click, key, choose } = user;
      await click('.tl-clip:has-text("ball.mp4")');
      await click('#t-isolate');
      await click('.menu >> text=Blur a face or a thing');
      await followBall(user);
      await choose('.fx-row:has(.fx-label:text-is("Hide it with")) .fx-choice', 'color');
      await fiveFrames(key, 'ArrowRight');
      const sum = async (x) => (await colorAt(page, x, 0.5)).reduce((a, b) => a + b);
      // On a busy computer the exact frame can take a while.
      for (let i = 0; i < 10 && (await sum(0.42)) >= 60; i++) await page.waitForTimeout(200);
      assert.ok((await sum(0.42)) < 60, 'where the ball is now');
      assert.ok((await sum(0.2)) > 150, 'where it was');
      await fiveFrames(key, 'ArrowLeft');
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
        const { media, tl } = window.__oberon;
        return [...media, ...tl.clips.map((c) => c.m)].filter((m) => m.name === 'ball.mp4').length;
      });
      assert.strictEqual(left, 0);
    },
  ],
];
