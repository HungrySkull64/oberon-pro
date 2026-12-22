'use strict';
// The Project settings window.
const assert = require('node:assert');

const settings = (page) => page.evaluate(() => ({ ...window.__wavecut.project }));
const open = async ({ click }) => {
  await click('#project-btn');
  await click('.menu-item:has-text("Project settings")');
};

module.exports = [
  [
    'look at the project settings and cancel',
    async (user) => {
      const before = await settings(user.page);
      await open(user);
      await user.click('.ex-chip:has-text("YouTube 4K")');
      await user.key('Escape');
      assert.deepStrictEqual(await settings(user.page), before);
    },
  ],
  [
    'set a custom size, frame rate and sound',
    async (user) => {
      await open(user);
      await user.choose('#ps-shape', '9:16');
      await user.choose('#ps-size', '720');
      await user.choose('#ps-rate', '24/1');
      await user.choose('#ps-mono', 'true');
      await user.choose('#ps-sound-rate', '44100');
      await user.page.locator('#ps-w').fill('600'); // still being typed when Enter is pressed
      await user.key('Enter');
      const { preset, w, h, fps, mono, soundRate } = await settings(user.page);
      assert.deepStrictEqual([preset, w, h, fps, mono, soundRate], ['custom', 600, 1280, 24, true, 44100]);
    },
  ],
  [
    'undo and redo the settings',
    async ({ page, key }) => {
      await key('Control+z');
      assert.strictEqual((await settings(page)).fps, 30);
      await key('Control+Shift+z');
      assert.strictEqual((await settings(page)).w, 600);
    },
  ],
];
