'use strict';
// Grading: wheels, curves, a look from a file, matching, and the Scopes panel.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { effect } = require('./places');

const CARD = '.fx-card:has-text("Color Wheels")';

// Drags far past an edge, where it stops, as sizes differ a little between computers.
async function dragFar(page, selector, from, by) {
  const target = page.locator(selector).first();
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  const [x, y] = [box.x + from[0] * box.width, box.y + from[1] * box.height];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by[0], y + by[1], { steps: 4 });
  await page.mouse.up();
}

const find = async (page, name) => {
  await page.fill('.lib-find', name);
  await page.dblclick(effect(name));
};

module.exports = [
  [
    'tint the shadows with a color wheel',
    async ({ page, click }) => {
      await page.evaluate(() => {
        const { tl, addClip, media, showPanel } = window.__wavecut;
        const end = Math.ceil(Math.max(0, ...tl.clips.map((c) => c.start + c.out - c.in)));
        const pick = (name) => media.find((m) => m.name === name);
        const first = addClip(pick('one.mp4'), 'V1', end);
        addClip(pick('two.mp4'), 'V1', end + 4);
        tl.selected = new Set([first.id]);
        showPanel('effects');
      });
      await click('.lib-tabs [data-tab="video"]');
      await find(page, 'Color Wheels');
      await dragFar(page, '.wh-wheel', [0.5, 0.5], [400, 0]);
    },
  ],
  [
    'match it to the next clip, and undo that',
    async ({ page, click, key, wait }) => {
      await click(`${CARD} button:has-text("Match to")`);
      await click('.menu-item:has-text("two.mp4") >> nth=-1');
      await wait(() => document.getElementById('hint').textContent === 'Colors matched to two.mp4');
      // Not kept: the last digit may differ with the graphics driver.
      await key('Control+z');
    },
  ],
  [
    'bend a curve',
    async ({ page }) => {
      await find(page, 'Curves');
      await dragFar(page, '.cv-box', [0.005, 0.995], [0, -900]);
    },
  ],
  [
    'use a look file',
    async ({ page, dir, click, wait }) => {
      const file = path.join(dir, 'Swap.cube');
      const rows = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `${(i >> 2) & 1} ${(i >> 1) & 1} ${i & 1}`);
      fs.writeFileSync(file, `LUT_3D_SIZE 2\n${rows.join('\n')}\n`);
      await find(page, 'Look File');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('.fx-lut')]);
      await chooser.setFiles(file);
      await wait(() => document.querySelector('.fx-lut').textContent === 'Swap');
    },
  ],
  [
    'forget the look, and get it back on the clip with Undo',
    async ({ click, key, wait }) => {
      await click('.fx-lut');
      await click('.menu-item:has-text("Forget")');
      await wait(() => document.querySelector('.fx-lut').textContent === 'Open a .cube file…');
      await key('Control+z');
      await wait(() => document.querySelector('.fx-lut').textContent === 'Swap');
    },
  ],
  [
    'show the scopes',
    async ({ page, key, wait }) => {
      await page.press('.lib-find', 'Escape');
      await key('Shift+8');
      await wait(() => document.getElementById('scope-word').textContent);
      assert.strictEqual(await page.locator('#scope-views canvas').count(), 2);
    },
  ],
];
