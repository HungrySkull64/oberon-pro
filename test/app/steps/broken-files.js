'use strict';
// Files with something wrong: a recording that doesn't tell its length, a video that was only
// partly copied, and one that is gone while it is being edited.
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { ffmpegPath } = require('../../../src/main/ffmpeg');
const { row } = require('./places');

const makeVideo = (seconds, file, ...how) =>
  execFileSync(ffmpegPath(), [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=320x180:r=30:d=${seconds}`],
    ...['-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-g', '15', ...how, file],
  ]);

async function addAndPlace({ page, doubleClick, wait }, file) {
  const name = path.basename(file);
  await page.evaluate((f) => window.__oberon.addMedia([f]), file);
  await wait((n) => window.__oberon.media.some((m) => m.name === n && m.info && m.thumb), name);
  await doubleClick(row(name));
  await wait((n) => window.__oberon.tl.clips.some((c) => c.m.name === n), name);
}

module.exports = [
  [
    'place a recording that does not tell its length',
    async (user) => {
      const { page, dir, key, answer, wait } = user;
      await answer({ button: 1 }); // nothing to save
      await key('Control+Alt+n');
      await wait(() => window.__oberon.work.name === 'Untitled project' && !window.__oberon.work.busy);
      const file = path.join(dir, 'recorded.mkv');
      makeVideo(2, file, '-f', 'matroska', '-live', '1');
      await addAndPlace(user, file);
      const long = await page.evaluate(() => window.__oberon.clipLen(window.__oberon.tl.clips[0]));
      assert.ok(Math.abs(long - 2) < 0.05, `${long} s`);
    },
  ],
  [
    'an export says that a file in it was only partly copied',
    async (user) => {
      const { page, dir, key, choose, click, wait, answer } = user;
      const file = path.join(dir, 'half.mp4');
      makeVideo(6, file, '-movflags', '+faststart');
      fs.truncateSync(file, Math.round(fs.statSync(file).size / 2));
      await addAndPlace(user, file);
      await key('Control+m');
      await click('.ex-range:has([value="all"])');
      for (const [what, value] of Object.entries({ format: 'h264', size: '720', rate: '24/1' }))
        await choose(`#ex-${what}`, value);
      await page.locator('#ex-name').fill('broken off');
      await answer({ open: dir });
      await click('#ex-pick');
      await wait((d) => document.getElementById('ex-folder').textContent === d, dir);
      await click('#ex-go');
      await wait(() => ['done', 'failed'].includes(document.getElementById('export').dataset.stage));
      assert.strictEqual(await page.textContent('#ex-error'), '');
      assert.match(await page.textContent('#ex-result'), /half\.mp4 has no more picture after 0:0[23], /);
      await click('.ex-stage:visible .ex-close');
    },
  ],
  [
    'playing goes on past a file that is gone, and says so',
    async ({ page, dir, key, wait }) => {
      fs.renameSync(path.join(dir, 'half.mp4'), path.join(dir, 'away.mp4'));
      await key('Home');
      for (let i = 0; i < 9; i++) await key('Shift+ArrowRight');
      await key('Space');
      await wait(() => window.__oberon.tl.playhead > 3);
      await key('Space');
      assert.match(await page.textContent('#hint'), /half\.mp4 can't be found/);
      assert.ok(await page.locator(`${row('half.mp4')}:has-text("missing")`).isVisible());
      await key('Home');
    },
  ],
  [
    'it is found when it is back',
    async ({ page, dir, wait }) => {
      fs.renameSync(path.join(dir, 'away.mp4'), path.join(dir, 'half.mp4'));
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await wait(() => window.__oberon.media.every((m) => !m.missing));
    },
  ],
  [
    'leave the broken files behind',
    async ({ click, wait }) => {
      await click('#project-btn');
      await click('.menu-item:has-text("Start page")');
      await wait(() => !document.getElementById('start').hidden);
      await click('.st-project:has-text("Last film")');
      await wait(() => window.__oberon.work.name === 'Last film' && !window.__oberon.work.busy);
    },
  ],
];
