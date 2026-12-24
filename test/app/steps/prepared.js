'use strict';
/* global prog, drawSeconds:writable, lookAgain, prepareParts, prepared, partsOpen, keyOfPart, canvas */
// Heavy parts of the edit are made ready while it is paused, and played instead of drawn.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// Has every part that may be heavy count as too slow, or not, however fast this computer is.
const slowComputer = (page, slow) =>
  page.evaluate((on) => {
    window.measured ||= drawSeconds;
    drawSeconds = on ? () => 1 : window.measured;
    prepared.easy.clear();
    lookAgain();
    prepareParts();
  }, slow);

const pick = async ({ click }, label) => {
  await click('#v-quality');
  await click(`.menu-item:has-text("${label}")`);
};

module.exports = [
  [
    'a heavy part is made ready while paused',
    async (user) => {
      await user.key('Home');
      await pick(user, 'Low');
      await slowComputer(user.page, true);
      await user.wait(() => prepared.ready.has(keyOfPart(0)));
      assert.ok(await user.page.locator('.tl-ready').count());
    },
  ],
  [
    'it plays in place of drawing it',
    async ({ page, key, wait }) => {
      await key('Space');
      await wait(() => prog.playing && [...partsOpen.values()].some((p) => p.canvas.hasFrame));
      const lit = await page.evaluate(() => {
        const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
        return data.some((v, i) => i % 4 < 3 && v > 60);
      });
      assert.ok(lit);
      await key('Space');
      assert.strictEqual(await page.evaluate(() => partsOpen.size), 0);
      await key('Home');
    },
  ],
  [
    'turning it off deletes what was made',
    async (user) => {
      await pick(user, 'Prepare heavy parts');
      assert.strictEqual(await user.page.locator('.tl-ready').count(), 0);
      const folder = path.join(user.dir, 'profile', 'Prepared parts');
      for (let i = 0; i < 50 && fs.readdirSync(folder).length; i++) await user.page.waitForTimeout(100);
      assert.deepStrictEqual(fs.readdirSync(folder), []);
      await slowComputer(user.page, false);
      await pick(user, 'Prepare heavy parts');
      await pick(user, 'Automatic');
    },
  ],
];
