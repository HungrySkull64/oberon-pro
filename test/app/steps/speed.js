'use strict';
// Playing clips faster and slower.
const assert = require('node:assert');

const clips = (page) =>
  page.evaluate(() =>
    window.__wavecut.tl.clips.map((c) => ({
      ...{ id: c.id, track: c.track, start: c.start, speed: c.speed, link: c.link },
      len: (c.out - c.in) / (c.speed || 1),
    })),
  );
// A video put at the end of the edit with another after it, and its sound.
const START = 70;
async function pair(page) {
  const all = await clips(page);
  return ['V1', 'A1'].map((track) => all.find((c) => c.track === track && c.start === START));
}

module.exports = [
  [
    'play a clip at half speed',
    async ({ page, click, key }) => {
      await page.evaluate((start) => {
        const { media, addClip } = window.__wavecut;
        const m = media.find((x) => x.name === 'one.mp4');
        for (const at of [start, start + 4]) addClip(m, 'V1', at);
      }, START);
      await key('\\');
      const [before] = await pair(page);
      const next = (await clips(page)).filter((c) => c.track === before.track && c.start > before.start);
      await click(`.tl-clip[data-id="${before.id}"]`, { button: 'right' });
      await click('.menu-item:has-text("Speed")');
      await click('#sp-presets button:has-text("0.5×")');
      await key('Enter');
      const [picture, sound] = await pair(page);
      assert.deepStrictEqual([picture.speed, sound.speed], [0.5, 0.5], 'its sound goes along');
      assert.ok(Math.abs(picture.len - 2 * before.len) < 0.04, `${before.len} became ${picture.len}`);
      const after = await clips(page);
      for (const c of next) {
        const by = after.find((x) => x.id === c.id).start - c.start;
        assert.ok(Math.abs(by - (picture.len - before.len)) < 0.04, 'what follows moves along');
      }
    },
  ],
  [
    'type a speed with the keyboard, then undo it all',
    async ({ page, key }) => {
      await key('Control+r');
      await page.locator('#sp-number').fill('3');
      await key('Enter');
      assert.strictEqual((await pair(page))[0].speed, 3);
      await key('Control+z');
      await key('Control+z');
      assert.strictEqual((await pair(page))[0].speed, undefined);
      await key('Control+z');
      await key('Control+z');
      await key('Home');
    },
  ],
];
