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
  [
    'go into the Color space and add steps',
    async ({ page, key, click }) => {
      await key('Home');
      await page.evaluate(() => {
        const { tl } = window.__wavecut;
        // Where the clip with the wheels is.
        const c = tl.clips.find((x) => x.effects.some((e) => e.type === 'wheels'));
        tl.playhead = c.start;
      });
      await key('g');
      await click('#gr-add');
      await click('.menu-item:has-text("Picked Color")');
      assert.ok(await page.locator('.sampler').isVisible());
      await key('Escape');
      assert.ok(!(await page.locator('.sampler').isVisible()));
      await click('.gr-step:has-text("Look File") .gr-dot');
      await click('.gr-step:has-text("Picked Color")', { button: 'right' });
      await page.fill('.menu-input', 'Her jacket');
      await page.press('.menu-input', 'Enter');
      assert.ok(await page.locator('.gr-step.chosen:has-text("Her jacket")').isVisible());
    },
  ],
  [
    'compare it with the picture before grading',
    async ({ page, key }) => {
      await key('b');
      assert.ok(await page.locator('.compare-line').isVisible());
      await key('b');
      assert.ok(!(await page.locator('.compare-line').isVisible()));
    },
  ],
  [
    'keep the grade, and use a ready-made look instead',
    async ({ page, click }) => {
      await click('#gr-menu');
      await page.fill('.menu-input', 'My grade');
      await page.press('.menu-input', 'Enter');
      assert.ok(await page.locator('.look-group:has-text("Yours") .look-use:has-text("My grade")').isVisible());
      await click('.look-use:has-text("Soft film")');
    },
  ],
  [
    'use it on the next clip too',
    async ({ click }) => {
      await click('#gr-menu');
      await click('.menu-item:has-text("The next clip")');
    },
  ],
  [
    'save the grade as a look file',
    async ({ answer, dir, click, wait }) => {
      const file = path.join(dir, 'Soft.cube');
      await answer({ save: file });
      await click('#gr-menu');
      await click('.menu-item:has-text("33 steps")');
      await wait(() => document.getElementById('hint').textContent === 'Saved Soft.cube');
      const rows = fs.readFileSync(file, 'utf8').trim().split('\n');
      assert.strictEqual(rows.length, 4 + 33 ** 3);
    },
  ],
  [
    'reset the color of the clip, and get it back with Undo',
    async ({ page, key, click }) => {
      const steps = () => page.locator('.gr-step').count();
      const before = await steps();
      await click('#gr-reset');
      assert.strictEqual(await steps(), 0);
      assert.ok(await page.locator('#gr-reset').isDisabled());
      await key('Control+z');
      assert.strictEqual(await steps(), before);
    },
  ],
  [
    'go back to editing from the top left, with every panel still in its place',
    async ({ page, click }) => {
      const places = () =>
        page.evaluate(() =>
          ['Effects', 'Adjust', 'Preview', 'Media', 'Timeline'].map((title) => {
            const tab = [...document.querySelectorAll('.dock-tab')].find((b) => b.textContent === title);
            const { x, y } = tab.closest('.dock-group').getBoundingClientRect();
            return [title, ...[x, y].map(Math.round)];
          }),
        );
      const inside = await places();
      await click('.dock-group:has(.dock-tab:text-is("Looks")) .space-back:has-text("Back to editing")');
      assert.deepStrictEqual(await places(), inside);
      assert.ok(await page.locator('.dock-tabs:has-text("Adjust") #color-btn:text-is("Color")').isVisible());
    },
  ],
];
