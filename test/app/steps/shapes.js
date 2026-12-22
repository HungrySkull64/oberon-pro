'use strict';
// Text and shapes: adding them, changing them on the picture, and cutting with
// them. How large the picture is drawn differs from one computer to the next, so
// what is dragged on it is checked here and then undone.
const assert = require('node:assert');
const { exportTo } = require('./export-to');

const control = (name, row) => `.fx-card:has(.fx-name:text-is("${name}")) .fx-row:has(.fx-label:text-is("${row}"))`;
// The values of the text or shape selected.
const values = (page) =>
  page.evaluate(() => {
    const { tl } = window.__wavecut;
    const c = tl.clips.find((x) => tl.selected.has(x.id));
    return c.effects.find((e) => ['text', 'shape'].includes(e.type)).params;
  });

async function dragBy(page, selector, dx, dy) {
  const box = await page.locator(selector).first().boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}

// What the preview shows, as one number: another picture gives another number.
const pictureNow = (page) =>
  page.evaluate(async () => {
    await new Promise((r) => {
      setTimeout(r, 400); // the exact frame
    });
    const from = document.getElementById('canvas');
    const { data } = from.getContext('2d').getImageData(0, 0, from.width, from.height);
    return data.reduce((sum, v) => (sum * 31 + v) % 1000003, 0);
  });

module.exports = [
  [
    'add text and type its words',
    async ({ page, key }) => {
      await key('Shift+Digit4');
      await key('Home');
      await key('t');
      await page.keyboard.type('Big news');
      await key('Enter');
      await page.keyboard.type('today');
      await key('Escape');
    },
  ],
  [
    'give the text another look',
    async ({ click }) => {
      await click('.fx-card:has(.fx-words) .fx-look');
      await click('.menu >> text=Yellow caption');
    },
  ],
  [
    'add a star with a gradient',
    async ({ click, choose, type }) => {
      await click('#t-shape');
      await click('.menu >> text=Star');
      await choose(`${control('Shape', 'Fill')} .fx-choice`, 'gradient');
      await type(`${control('Shape', 'Second opacity')} .fx-val`, '20');
      await type(`${control('Shape', 'Points')} .fx-val`, '7');
    },
  ],
  [
    'move, resize and turn it on the picture',
    async ({ page, key }) => {
      const start = await values(page);
      await dragBy(page, '.shape-frame', 80, 3);
      const moved = await values(page);
      assert.ok(moved.x > start.x + 50 && moved.y === 0, 'it moves, and catches on the middle');
      await dragBy(page, '.shape-handle.corner >> nth=3', 40, 40);
      const larger = await values(page);
      assert.ok(larger.w > start.w + 20 && Math.abs(larger.w - larger.h) < 0.2, 'a corner keeps its proportions');
      await dragBy(page, '.shape-handle.turn', 60, 40);
      assert.ok((await values(page)).turn > 10, 'the top handle turns it');
      for (let i = 0; i < 3; i++) await key('Control+z');
      assert.deepStrictEqual(await values(page), start);
    },
  ],
  [
    'clip what is below to a shape, and cut a hole in it',
    async ({ page, choose, key }) => {
      const use = `${control('Shape', 'Use it to')} .fx-choice`;
      const seen = [await pictureNow(page)];
      for (const what of ['keep', 'hole']) {
        await choose(use, what);
        seen.push(await pictureNow(page));
      }
      assert.strictEqual(new Set(seen).size, 3, 'the picture changes each time');
      await key('Control+z');
    },
  ],
  [
    'cut a clip to a circle',
    async ({ click, type }) => {
      await click('.tl-lane[data-track="V1"] .tl-clip');
      await click('#t-shape');
      await click('.menu >> text=Cut the clip to a shape');
      await type(`${control('Cut to a shape', 'Width')} .fx-val`, '600');
    },
  ],
  ['export text and shapes', exportTo('shapes.mp4', { format: 'h264', size: '720', rate: '24/1' })],
];
