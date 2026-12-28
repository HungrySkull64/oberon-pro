'use strict';
// Areas drawn on the picture, which an effect is kept to: point by point, freely, with the
// magic wand, and changing them.
const assert = require('node:assert');
const path = require('node:path');
const { makeBallVideo } = require('../../ball-video');
const { namelessControls } = require('./names');
const { row } = require('./places');

const CLIP = '.tl-clip:has-text("drawn.mp4")';
const WHERE = '.fx-row:has(.fx-label:text-is("Where")) .fx-choice';

// A place on the picture, 0 to 1 across and down, on the page.
async function on(page, [x, y]) {
  const box = await page.locator('#canvas').boundingBox();
  return [box.x + box.width * x, box.y + box.height * y];
}
const clickOn = async (page, place, options) => page.mouse.click(...(await on(page, place)), options);
async function dragOn(page, places) {
  await page.mouse.move(...(await on(page, places[0])));
  await page.mouse.down();
  for (const place of places.slice(1)) await page.mouse.move(...(await on(page, place)), { steps: 2 });
  await page.mouse.up();
}

// Waits until the preview is inverted at some places, which makes the dark video light, and
// not at others. None of them may be on the ball.
const looks = (wait, light, dark) =>
  wait(
    ([inside, outside]) => {
      const c = document.getElementById('canvas');
      const isLight = ([x, y]) => {
        const at = [Math.min(c.width - 1, Math.floor(x * c.width)), Math.floor(y * c.height)];
        return c.getContext('2d').getImageData(...at, 1, 1).data[0] > 150;
      };
      return inside.every(isLight) && !outside.some(isLight);
    },
    [light, dark],
  );
const points = (page) => page.locator('.area-point').count();

module.exports = [
  [
    'keep an effect to a shape, clicked point by point',
    async ({ page, dir, click, doubleClick, choose, key, answer, wait }) => {
      await answer({ button: 1 }); // nothing to save
      await key('Control+Alt+n');
      await wait(() => window.__oberon.work.name === 'Untitled project' && !window.__oberon.work.busy);
      const file = path.join(dir, 'drawn.mp4');
      makeBallVideo(file);
      await page.evaluate((f) => window.__oberon.addMedia([f]), file);
      await wait(() => window.__oberon.media.some((m) => m.name === 'drawn.mp4' && m.info && m.thumb));
      await doubleClick(row('drawn.mp4'));
      await click(CLIP);
      await click('.lib-tabs button:has-text("Video")');
      await page.fill('.lib-find', 'Invert');
      await doubleClick('.lib-tile:has-text("Invert")');
      await page.fill('.lib-find', '');
      await click('.fx-area-title:has-text("Blend & area")');
      await choose(WHERE, 'drawn');
      assert.ok(await page.locator('.area-says').isVisible(), 'drawing starts by itself');
      // Along the top of the picture, where a soft edge must not show.
      for (const place of [
        [0.002, 0.004],
        [0.998, 0.004],
        [0.998, 0.25],
        [0.5, 0.1],
      ])
        await clickOn(page, place);
      await page.keyboard.press('Backspace');
      await clickOn(page, [0.002, 0.25]);
      await clickOn(page, [0.002, 0.004]);
      assert.ok(await page.locator('.area-says').isHidden(), 'back at the first point it is done');
      assert.strictEqual(await points(page), 4);
      const [edge, below] = [
        [
          [0.5, 0],
          [0, 0.1],
          [1, 0.1],
        ],
        [
          [0.6, 0.5],
          [0.9, 0.9],
        ],
      ];
      await looks(wait, edge, below);
      assert.deepStrictEqual(await namelessControls(page), []);
    },
  ],
  [
    'draw another freely, and Esc leaves things as they are',
    async ({ page, click, key, wait }) => {
      await click('.area-buttons >> text=Draw more');
      await clickOn(page, [0.5, 0.5]);
      await key('Escape');
      assert.strictEqual(await points(page), 4);
      await click('.area-buttons >> text=Draw more');
      const ring = Array.from({ length: 24 }, (_, i) => (i / 24) * 2 * Math.PI);
      await dragOn(
        page,
        ring.map((a) => [0.8 + 0.1 * Math.cos(a), 0.7 + 0.17 * Math.sin(a)]),
      );
      const all = await points(page);
      assert.ok(all > 8 && all < 24, `${all} points`);
      await looks(wait, [[0.8, 0.7]], [[0.6, 0.6]]);
    },
  ],
  [
    'drag a point, add one on the line, and take it away with Delete',
    async ({ page, key, wait }) => {
      const before = await points(page);
      await dragOn(page, [
        [0.998, 0.25],
        [0.998, 0.45],
      ]);
      await looks(wait, [[0.97, 0.36]], [[0.5, 0.5]]);
      await dragOn(page, [
        [0.5, 0.35],
        [0.5, 0.6],
      ]);
      assert.strictEqual(await points(page), before + 1);
      await looks(wait, [[0.5, 0.52]], [[0.6, 0.9]]);
      await key('Delete');
      assert.strictEqual(await points(page), before);
      assert.strictEqual(await page.locator(CLIP).count(), 1, 'the clip stays');
      await key('Control+z');
      assert.strictEqual(await points(page), before + 1);
    },
  ],
  [
    'make a point round, and remove a whole shape',
    async ({ page, click }) => {
      const round = () => page.locator('.area-point[rx="4.5"]').count();
      const before = await round();
      const place = await on(page, [0.5, 0.6]);
      await page.mouse.dblclick(...place);
      assert.strictEqual(await round(), before + 1);
      await page.mouse.click(...place, { button: 'right' });
      await click('.menu >> text=Remove this shape');
      assert.strictEqual(await points(page), before);
    },
  ],
  [
    'the magic wand wraps a shape around the ball',
    async ({ page, click, key, wait }) => {
      await key('Home');
      await click('.area-buttons >> text=Magic wand');
      await wait(() => !document.getElementById('subject').hidden);
      await page.waitForTimeout(500);
      const box = await page.locator('#su-canvas').boundingBox();
      await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.5);
      await wait(() => {
        const go = document.getElementById('su-go');
        return !go.hidden && !go.disabled && go.textContent.startsWith('Done');
      });
      await key('Enter');
      await wait(() => document.getElementById('subject').hidden);
      const [wide, high] = await page.evaluate(() => {
        const places = window.__oberon.tl.clips[0].effects[0].params.areaPath.split(', ').map((p) => p.split(' '));
        const reach = (vs) => (Math.max(...vs) - Math.min(...vs)) / 100;
        return [0, 1].map((i) => reach(places.map((p) => +p[i])));
      });
      assert.ok(Math.abs(wide - 0.1875) < 0.02 && Math.abs(high - 0.333) < 0.03, `${wide} x ${high}`);
    },
  ],
  [
    'keyframes carry the shape along',
    async ({ page, click, key }) => {
      const left = () =>
        page.evaluate(() => {
          const [line, picture] = [document.querySelector('.area-line'), document.getElementById('canvas')];
          return (line.getBoundingClientRect().x - picture.getBoundingClientRect().x) / picture.clientWidth;
        });
      const start = await left();
      await click('.fx-row.loops .fx-key');
      for (let i = 0; i < 4; i++) await key('ArrowRight');
      await dragOn(page, [
        [0.25, 0.5],
        [0.45, 0.5],
      ]);
      const end = await left();
      assert.ok(Math.abs(end - start - 0.2) < 0.02);
      for (let i = 0; i < 2; i++) await key('ArrowLeft');
      const half = await left();
      assert.ok(Math.abs(half - start - 0.1) < 0.02, `halfway it is at ${half}, from ${start}`);
    },
  ],
  [
    'go back to the project from before',
    async ({ click, wait }) => {
      await click('#project-btn');
      await click('.menu-item:has-text("Start page")');
      await wait(() => !document.getElementById('start').hidden);
      await click('.st-project:has-text("Last film")');
      await wait(() => window.__oberon.work.name === 'Last film' && !window.__oberon.work.busy);
    },
  ],
];
