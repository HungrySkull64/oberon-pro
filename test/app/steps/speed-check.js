'use strict';
// The speed check: stopping it, and all of it, with its results copied and its settings used.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { namelessControls } = require('./names');

const openCheck = async ({ click }) => {
  await click('#v-quality');
  await click('.menu-item:has-text("Speed check")');
};
const stage = (page) => page.evaluate(() => document.getElementById('speed-check').dataset.stage);
const testFiles = (dir) => path.join(dir, 'profile', 'Speed check');
const edit = (page) =>
  page.evaluate(() => {
    const { tl, sequences, project, media } = window.__oberon;
    return JSON.stringify([tl.clips.length, tl.nextId, sequences.length, project, media.length]);
  });

module.exports = [
  [
    'stop a speed check',
    async (user) => {
      const { page, dir, click, key, wait } = user;
      await openCheck(user);
      assert.deepStrictEqual(await namelessControls(page), []);
      await click('#sc-go');
      await wait(() => document.getElementById('sc-now').textContent.startsWith('Making'));
      await key('Escape');
      await wait(() => document.getElementById('speed-check').hidden);
      assert.ok(!fs.existsSync(testFiles(dir)));
    },
  ],
  [
    'check the speed and use the settings that suit this computer',
    async (user) => {
      const { page, app, dir, click } = user;
      const before = await edit(page);
      await openCheck(user);
      await click('#sc-go');
      // Drawing effects takes long without a graphics card.
      await page.waitForFunction(
        () => ['done', 'failed'].includes(document.getElementById('speed-check').dataset.stage),
        undefined,
        { timeout: 240000 },
      );
      assert.strictEqual(await stage(page), 'done', await page.textContent('#sc-error'));
      assert.deepStrictEqual(await namelessControls(page), []);
      assert.strictEqual(await edit(page), before, 'the project was touched');
      assert.ok(!fs.existsSync(testFiles(dir)));
      await click('#sc-copy');
      await page.waitForFunction(() => document.getElementById('sc-copy').textContent === 'Copied');
      const text = await app.evaluate(({ clipboard }) => clipboard.readText());
      assert.match(text, /speed check[^]*1080p: [\d.]+ fps[^]*Processor: [\d.]+ fps/);
      assert.ok(!text.includes(dir), 'the results name a folder');
      // The app draws without a graphics card here, so playing has to get lighter.
      await click('#sc-use');
      await click('#v-quality');
      await page.waitForSelector('.menu-item[aria-checked="true"]:has-text("Lighter while playing")');
      await click('.menu-item:has-text("Lighter while playing")');
    },
  ],
];
