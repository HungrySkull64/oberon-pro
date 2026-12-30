'use strict';
// Nothing may change the clips on a locked track: not effects, transitions or
// pasting. And a change that is refused leaves Undo and Redo as they were.
const assert = require('node:assert');

const lock = (id) => `.tl-head[data-head="${id}"] .tl-switch[data-field="lock"]`;
const clips = (page) => page.evaluate(() => JSON.stringify(window.__oberon.tl.clips.map(({ m, ...c }) => c)));

module.exports = [
  [
    'locked clips take no effects, transitions or pasting',
    async ({ page, key, click, doubleClick }) => {
      await key('Control+a');
      await key('Control+c');
      for (const id of await page.evaluate(() => window.__oberon.TRACKS.map((t) => t.id))) {
        await page.locator(lock(id)).scrollIntoViewIfNeeded();
        await click(lock(id));
      }
      const before = await clips(page);
      await key('Shift+7');
      await click('.lib-tabs .tool:text-is("Video")');
      await doubleClick('.lib-tile:has-text("Glow")');
      await key('Shift+D');
      await key('Control+v');
      assert.strictEqual(await clips(page), before);
    },
  ],
  [
    'a track that cannot be deleted leaves Redo alone',
    async ({ page, key, click }) => {
      await key('Control+z');
      const left = await page.evaluate(() => window.__oberon.tl.redo.length);
      const head = await page.evaluate(() => window.__oberon.tl.clips[0].track);
      await click(`.tl-head[data-head="${head}"]`, { button: 'right' });
      await click('.menu-item:has-text("Delete")');
      assert.strictEqual(await page.evaluate(() => window.__oberon.tl.redo.length), left);
    },
  ],
];
