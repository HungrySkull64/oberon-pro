'use strict';
/* global pace, rewind, prog, src, scrubSound, activeMode, openSource */
// Playing faster and backwards, with the buttons and with J, K and L.
const assert = require('node:assert');

const buttons = (page) => page.evaluate(() => ['rewind', 'fast'].map((id) => document.getElementById(id).textContent));
const now = (page) => page.evaluate(() => activeMode().time());

// How many seconds of the edit go by in one.
async function measured(page) {
  return page.evaluate(async () => {
    const [t, at] = [activeMode().time(), performance.now()];
    await new Promise((done) => {
      setTimeout(done, 500);
    });
    return (activeMode().time() - t) / ((performance.now() - at) / 1000);
  });
}

const near = (speed, wanted) => assert.ok(Math.abs(speed - wanted) < 0.5, `${speed} instead of ${wanted}`);

module.exports = [
  [
    'play faster with the button, and at normal speed after a stop',
    async ({ page, key, click, wait }) => {
      await key('Home');
      for (const speed of ['1.5×', '2×', '2.5×', '3×', '4×', '5×', '5×']) {
        await click('#fast');
        assert.deepStrictEqual(await buttons(page), ['◀◀', speed]);
      }
      await wait(() => prog.playing && activeMode().time() > 0); // the clock runs once sound is heard
      near(await measured(page), 5);
      await key('Space');
      assert.deepStrictEqual(await buttons(page), ['◀◀', '▶▶']);
      await key('Space');
      await wait(() => prog.playing);
      assert.strictEqual(await page.evaluate(() => pace.speed), 1);
      await key('Space');
      await key('Home');
    },
  ],
  [
    'rewind with the button to the start, where it stops',
    async ({ page, key, click, wait }) => {
      await key('End');
      await click('#rewind');
      await click('#rewind');
      assert.deepStrictEqual(await buttons(page), ['2×', '▶▶']);
      near(await measured(page), -2);
      await wait(() => scrubSound.heard !== null);
      await page.evaluate(() => activeMode().seek(1));
      assert.deepStrictEqual(await buttons(page), ['◀◀', '▶▶']);
      await click('#rewind');
      await wait(() => !rewind.on);
      assert.strictEqual(await now(page), 0);
    },
  ],
  [
    'J and L go faster and turn round, K stops',
    async ({ page, key, wait }) => {
      await key('l');
      await key('l');
      await key('l');
      assert.deepStrictEqual(await buttons(page), ['◀◀', '2×']);
      // Far enough on to have room to go back: a slow computer takes a while to start.
      await wait(() => prog.playing && activeMode().time() > 1);
      await key('j');
      assert.deepStrictEqual(await buttons(page), ['1×', '▶▶']);
      near(await measured(page), -1);
      await key('k');
      assert.deepStrictEqual(await buttons(page), ['◀◀', '▶▶']);
      await key('Home');
    },
  ],
  [
    'the same for a clip from Media',
    async ({ page, key, click, wait }) => {
      await page.evaluate(() => {
        const { media } = window.__oberon;
        openSource(media.find((m) => m.name === 'one.mp4'));
      });
      await click('#fast');
      await key('k'); // while it is still starting
      await click('#fast');
      await click('#fast');
      await wait(() => src.playing && src.sources.length);
      near(await measured(page), 2);
      await click('#rewind');
      near(await measured(page), -1.5);
      await key('k');
      await key('Home');
      await key('Escape');
    },
  ],
];
