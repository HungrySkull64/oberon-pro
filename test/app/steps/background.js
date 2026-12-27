'use strict';
/* global background */
// Exporting while the person keeps editing (src/app/export/background.js).
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { ffmpegPath } = require('../../../src/main/ffmpeg');

// Every picture and all of the sound in a file, as sums that can be compared.
const contentOf = (file) =>
  execFileSync(ffmpegPath(), ['-v', 'error', '-i', file, '-f', 'framemd5', '-'], { encoding: 'utf8', maxBuffer: 1e8 });

const windowCount = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
const unfinished = (dir) => fs.readdirSync(dir).filter((name) => name.includes('.exporting'));
const buttonSays = (words) => document.getElementById('do-export').textContent.startsWith(words);

async function startBehind({ page, key, click, wait }, name, range = 'marks') {
  await key('Control+m');
  await click(`.ex-range:has([value="${range}"])`);
  await page.locator('#ex-name').fill(name);
  await click('#ex-go');
  await wait(() => document.getElementById('export').hidden);
}

module.exports = [
  [
    'the option to keep editing comes with a warning',
    async ({ page, key, click }) => {
      await key('Control+m');
      assert.ok(!(await page.locator('#ex-warning').isVisible()));
      await click('#ex-background');
      assert.match(await page.textContent('#ex-warning'), /most of your computer’s power/);
      assert.ok(await page.locator('#ex-warning').isVisible());
      await key('Escape');
    },
  ],
  [
    'edit while it exports',
    async (user) => {
      const { app, page, dir, key, click, wait } = user;
      // The settings are those of the last video, "edit 2", but for the format.
      await key('Control+m');
      await user.choose('#ex-format', 'h264');
      await key('Escape');
      await startBehind(user, 'behind');
      assert.strictEqual(await windowCount(app), 2);
      // All clips go while it is at work. The file must not notice.
      await key('Control+a');
      await key('Delete');
      assert.strictEqual(await page.evaluate(() => window.__oberon.tl.clips.length), 0);
      await wait(buttonSays, 'Video ready');
      await key('Control+z');
      await click('#do-export');
      const out = await page.getAttribute('#ex-result', 'title');
      await click('.ex-stage:visible .ex-close');
      assert.ok(await page.evaluate(buttonSays, 'Export'));
      assert.strictEqual(out, path.join(dir, 'behind.mp4'));
      assert.strictEqual(contentOf(out), contentOf(path.join(dir, 'edit 2.mp4')));
      assert.strictEqual(await windowCount(app), 1);
      return out;
    },
  ],
  [
    'stop an export in the background',
    async (user) => {
      const { app, page, dir, key, click, wait } = user;
      await startBehind(user, 'stopped', 'all');
      await wait(() => background.news.p > 0);
      await click('#do-export');
      await click('#ex-keep'); // back to the edit, and it goes on
      assert.ok(await page.evaluate(() => background.news.stage === 'busy'));
      await click('#do-export');
      await click('#ex-stop');
      await wait(() => document.getElementById('export').dataset.stage === 'setup');
      assert.deepStrictEqual(unfinished(dir), []);
      assert.ok(!fs.existsSync(path.join(dir, 'stopped.mp4')));
      assert.strictEqual(await windowCount(app), 1);
      await key('Escape');
    },
  ],
  [
    'the hidden window breaking down does no harm',
    async (user) => {
      const { app, page, dir, click, wait } = user;
      await startBehind(user, 'broken', 'all');
      await wait(() => background.news.p > 0);
      await app.evaluate(({ BrowserWindow }) => {
        const hidden = BrowserWindow.getAllWindows().find((w) => !w.isVisible());
        hidden.webContents.forcefullyCrashRenderer();
      });
      await wait(buttonSays, 'Export failed');
      await click('#do-export');
      assert.match(await page.textContent('#ex-error'), /Your edit is fine/);
      await click('#ex-back');
      await click('#ex-background');
      await click('.ex-stage:visible .ex-close');
      assert.deepStrictEqual(unfinished(dir), []);
      assert.strictEqual(await windowCount(app), 1);
    },
  ],
];
