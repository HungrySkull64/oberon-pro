'use strict';
// Slow motion with pictures drawn in between the ones that were filmed: a ball that rolls
// moves on in every frame, paused, exported and backwards.
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { ffmpegPath } = require('../../../src/main/ffmpeg');
const { BALL, makeBallVideo } = require('../../ball-video');
const { exportTo } = require('./export-to');
const { row } = require('./places');

const SPEED = 0.25;
// Where the ball should be, `frame` frames into the slowed clip at so many a second.
const rightOf = (fps) => (frame) => BALL.x((frame * SPEED * 30) / fps);
const projectFps = (page) => page.evaluate(() => window.__oberon.project.fps);

// Where the ball's middle is in the pixels of a picture so wide, for one 640 wide.
function ballIn(data, width) {
  let [sum, count] = [0, 0];
  for (let i = 0; i < data.length; i += 4)
    if (data[i] > 165) {
      sum += (i / 4) % width;
      count++;
    }
  return ((sum / count + 0.5) * 640) / width;
}

async function ballOnPreview(page) {
  await page.waitForTimeout(400); // the exact frame
  // Counted in the page: handing all the pixels over takes long.
  return page.evaluate(`{
    const c = document.getElementById('canvas');
    (${ballIn})(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width);
  }`);
}

async function ballWhilePaused({ page, key }, count) {
  await key('Home');
  const seen = [];
  for (let i = 0; i < count; i++) {
    seen.push(await ballOnPreview(page));
    await key('ArrowRight');
  }
  return seen;
}

function ballInFile(file) {
  const raw = ['-vf', 'scale=640:360', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'];
  const all = execFileSync(ffmpegPath(), ['-v', 'error', '-i', file, ...raw], { maxBuffer: 1e9 });
  const size = 640 * 360 * 4;
  return Array.from({ length: all.length / size }, (_, i) => ballIn(all.subarray(i * size, (i + 1) * size), 640));
}

const near = (seen, right, off, what) =>
  seen.forEach((x, i) => assert.ok(Math.abs(x - right(i)) < off, `${what}, frame ${i}: ${x}, not ${right(i)}`));

module.exports = [
  [
    'slow a clip down, and it moves on in every frame',
    async (user) => {
      const { page, dir, click, doubleClick, choose, key, wait } = user;
      const file = path.join(dir, 'ball.mp4');
      makeBallVideo(file);
      await click('#bin-sequence');
      await page.evaluate((f) => window.__oberon.addMedia([f]), file);
      await wait(() => window.__oberon.media.some((m) => m.name === 'ball.mp4' && m.info && m.thumb));
      await doubleClick(row('ball.mp4'));
      await choose('#preset', '16:9');
      await click('.tl-clip:has-text("ball.mp4")');
      await key('Control+r');
      assert.ok(await page.locator('#sp-smooth-row').isHidden(), 'only for what is slow');
      await click(`#sp-presets button:has-text("${SPEED}×")`);
      assert.ok(await page.locator('#sp-smooth').isChecked());
      await key('Enter');
      near(await ballWhilePaused(user, 7), rightOf(await projectFps(page)), 1.5, 'paused');
    },
  ],
  [
    'export the slow motion',
    async (user) => {
      const file = await exportTo('slow', { format: 'h264', size: '720', rate: '24/1' }, 'all')(user);
      // After the last filmed frame there is nothing to go to: it stays.
      near(ballInFile(file).slice(0, 22), rightOf(24), 1.5, 'exported');
      return file;
    },
  ],
  [
    'play it, backwards too, and turn the smoothing off',
    async (user) => {
      const { page, click, key, wait } = user;
      const fps = await projectFps(page);
      await key('Home');
      await key('Space');
      await wait(() => window.__oberon.tl.playhead > 0.5);
      await key('Space');
      await click('.tl-clip:has-text("ball.mp4")', { button: 'right' });
      await click('.menu-item:has-text("Play backwards")');
      const back = await ballWhilePaused(user, 9);
      const steps = back.slice(1).map((x, i) => back[i] - x);
      assert.ok(
        steps.slice(4).every((by) => Math.abs(by - rightOf(fps)(1) + BALL.x(0)) < 1),
        `backwards by ${steps}`,
      );
      await key('Control+z');
      await key('Control+r');
      await click('#sp-smooth');
      await key('Enter');
      near(await ballWhilePaused(user, 6), (i) => BALL.x(Math.floor((i * SPEED * 30) / fps + 1e-6)), 1.5, 'as filmed');
      await key('Control+z');
    },
  ],
  [
    'delete the sequence and the ball',
    async ({ page, click, answer, key, wait }) => {
      await answer({ button: 0 });
      const [name, before] = await page.evaluate(() => [
        window.__oberon.stage.now.name,
        window.__oberon.sequences.length,
      ]);
      await click(row(name), { button: 'right' });
      await click('.menu-item:has-text("Delete")');
      await wait((n) => window.__oberon.sequences.length < n, before);
      await click(row('ball.mp4'));
      await key('Delete');
      await key('Escape');
      await key('Home');
    },
  ],
];
