'use strict';
// Taking the shaking out of a clip that was filmed by hand.
const assert = require('node:assert');
const path = require('node:path');
const { makeShakyVideo } = require('../../shaky-video');
const { namelessControls } = require('./names');
const { row } = require('./places');

// Where the white dot is on the preview, in pixels of a picture 640 wide.
const dotAt = (page) =>
  page.evaluate(async () => {
    await new Promise((r) => {
      setTimeout(r, 400); // the exact frame
    });
    const c = document.getElementById('canvas');
    const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    const sum = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 225) continue;
      sum[0] += (i / 4) % c.width;
      sum[1] += Math.floor(i / 4 / c.width);
      sum[2]++;
    }
    return [sum[0] / sum[2], sum[1] / sum[2]].map((v) => (v * 640) / c.width);
  });

// The most the dot moves from one frame to the next, over a few frames from the start.
async function shaking({ page, key }) {
  await key('Home');
  let [most, last] = [0, await dotAt(page)];
  for (let i = 0; i < 6; i++) {
    await key('ArrowRight');
    const now = await dotAt(page);
    most = Math.max(most, Math.hypot(now[0] - last[0], now[1] - last[1]));
    last = now;
  }
  await key('Home');
  return most;
}

module.exports = [
  [
    'steady a shaky clip from its menu, and it holds still',
    async (user) => {
      const { page, dir, click, doubleClick, choose, wait } = user;
      const file = path.join(dir, 'shaky.mp4');
      makeShakyVideo(file);
      await click('#bin-sequence');
      await page.evaluate((f) => window.__oberon.addMedia([f]), file);
      await wait(() => window.__oberon.media.some((m) => m.name === 'shaky.mp4' && m.info && m.thumb));
      await doubleClick(row('shaky.mp4'));
      await choose('#preset', '16:9'); // large enough to measure in
      const filmed = await shaking(user);
      assert.ok(filmed > 5, `it shakes by ${filmed}`);
      await click('.tl-clip:has-text("shaky.mp4")', { button: 'right' });
      await click('.menu >> text=Steady shaky footage');
      await wait(() => window.__oberon.tl.clips.some((c) => c.effects.some((e) => e.params.motion)));
      await wait(() => !window.__oberon.looking.now);
      assert.ok(await page.locator('#shake-bar').isHidden());
      assert.deepStrictEqual(await namelessControls(page), []);
      const left = await shaking(user);
      assert.ok(left < filmed / 5, `it shakes by ${left}, and by ${filmed} before`);
    },
  ],
  [
    'hold the camera still, turn it off, and undo',
    async (user) => {
      const { page, choose, click, key } = user;
      await choose('.fx-row:has(.fx-label:text-is("Camera")) .fx-choice', 'still');
      assert.ok((await shaking(user)) < 1);
      assert.match(await page.locator('.su-face .su-note').textContent(), /^Zoomed in \d+%/);
      await click('[aria-label="Turn off Steady"]');
      assert.ok((await shaking(user)) > 5);
      await key('Control+z');
    },
  ],
  [
    'delete the sequence and the shaky clip',
    async ({ page, click, answer, key, wait }) => {
      await answer({ button: 0 });
      const [name, before] = await page.evaluate(() => [
        window.__oberon.stage.now.name,
        window.__oberon.sequences.length,
      ]);
      await click(row(name), { button: 'right' });
      await click('.menu-item:has-text("Delete")');
      await wait((n) => window.__oberon.sequences.length < n, before);
      await click(row('shaky.mp4'));
      await key('Delete');
      await key('Escape');
      await key('Home');
      assert.ok(await page.evaluate(() => window.__oberon.media.every((m) => m.name !== 'shaky.mp4')));
    },
  ],
];
