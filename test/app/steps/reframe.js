'use strict';
// A vertical version of a wide edit, with a camera that follows its subject.
const assert = require('node:assert');
const path = require('node:path');
const { makeBallVideo } = require('../../ball-video');
const { namelessControls } = require('./names');
const { row } = require('./places');

const tab = (name) => `.seq-tab:has-text("${name}")`;
const isOn = (wait, name) => wait((n) => window.__wavecut.stage.now.name === n, name);
const foundAll = (wait) =>
  wait(() => {
    const { watching, tl } = window.__wavecut;
    return !watching.list.length && tl.clips.some((c) => c.effects.some((e) => e.params.track));
  });

// Where the orange ball is on the preview, 0 to 1 across, or null.
const ballAcross = (page) =>
  page.evaluate(async () => {
    await new Promise((r) => {
      setTimeout(r, 500); // the exact frame
    });
    const c = document.getElementById('canvas');
    const line = c.getContext('2d').getImageData(0, c.height / 2, c.width, 1).data;
    const orange = [];
    for (let x = 0; x < c.width; x++) if (line[x * 4] > 180 && line[x * 4 + 2] < 90) orange.push(x);
    return orange.length ? (orange[0] + orange.at(-1)) / 2 / c.width : null;
  });

async function staysInView({ page, key }) {
  await key('Home');
  for (let i = 0; i < 3; i++) {
    const x = await ballAcross(page);
    assert.ok(x > 0.2 && x < 0.8, `look ${i}: at ${x}`);
    await key('ArrowRight');
    await key('ArrowRight');
  }
  await key('Home');
}

const making = [
  [
    'a wide sequence with a moving ball',
    async ({ page, dir, click, doubleClick, choose, wait }) => {
      const file = path.join(dir, 'ball.mp4');
      makeBallVideo(file);
      await click('#bin-sequence');
      await page.evaluate((f) => window.__wavecut.addMedia([f]), file);
      await wait(() => window.__wavecut.media.some((m) => m.name === 'ball.mp4' && m.info && m.thumb));
      await doubleClick(row('ball.mp4'));
      await choose('#preset', '16:9');
    },
  ],
  [
    'a vertical version of it, that keeps the ball in view',
    async (user) => {
      const { page, click, key, wait } = user;
      const wide = await page.evaluate(() => window.__wavecut.stage.now.name);
      await key('Shift+v');
      assert.deepStrictEqual(await namelessControls(page), []);
      await click('.menu >> text=Vertical 9:16');
      await isOn(wait, `${wide} vertical`);
      await foundAll(wait);
      assert.ok(await page.locator('#rf-bar').isHidden());
      await staysInView(user);
    },
  ],
  [
    'pick the ball by hand instead',
    async (user) => {
      const { page, click, wait } = user;
      await click('.tl-clip:has-text("ball.mp4")');
      await click('button:has-text("Follow something else")');
      await wait(() => !document.getElementById('subject').hidden);
      await page.waitForTimeout(500);
      const box = await page.locator('#su-canvas').boundingBox();
      await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.5);
      await wait(() => {
        const go = document.getElementById('su-go');
        return !go.hidden && !go.disabled;
      });
      await click('#su-go');
      await wait(() => window.__wavecut.tl.clips.some((c) => c.effects.some((e) => e.params.track?.picked.length)));
      await foundAll(wait);
      await staysInView(user);
    },
  ],
];

const leaving = [
  [
    'the wide one is as it was',
    async ({ page, click, wait }) => {
      const wide = await page.evaluate(() => window.__wavecut.stage.now.name.replace(' vertical', ''));
      await click(`${tab(wide)} .seq-name`);
      await isOn(wait, wide);
      const effects = await page.evaluate(() => window.__wavecut.tl.clips.map((c) => c.effects.length));
      assert.deepStrictEqual(effects, [0]);
      assert.ok(Math.abs((await ballAcross(page)) - 0.25) < 0.02);
    },
  ],
  [
    'delete both, and the ball',
    async ({ page, click, answer, key, wait }) => {
      await answer({ button: 0 });
      const wide = await page.evaluate(() => window.__wavecut.stage.now.name);
      for (const name of [`${wide} vertical`, wide]) {
        const before = await page.evaluate(() => window.__wavecut.sequences.length);
        await click(row(name), { button: 'right' });
        await click('.menu-item:has-text("Delete")');
        await wait((n) => window.__wavecut.sequences.length < n, before);
      }
      await click(row('ball.mp4'));
      await key('Delete');
      await key('Escape');
      await key('Home');
      assert.ok(await page.evaluate(() => window.__wavecut.media.every((m) => m.name !== 'ball.mp4')));
    },
  ],
];

module.exports = [...making, ...leaving];
