'use strict';
// Playing clips faster and slower.
const assert = require('node:assert');

const clips = (page) =>
  page.evaluate(() =>
    window.__wavecut.tl.clips.map((c) => ({
      ...{ id: c.id, track: c.track, start: c.start, speed: c.speed, link: c.link },
      ...{ ramp: c.ramp, back: c.back, len: window.__wavecut.clipLen(c) },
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
  [
    'slow down around a moment, and drag a point of the ramp',
    async ({ page, click, key }) => {
      await page.evaluate((start) => {
        const { media, addClip } = window.__wavecut;
        addClip(
          media.find((x) => x.name === 'one.mp4'),
          'V1',
          start,
        );
      }, START);
      const [before] = await pair(page);
      await key('Control+r');
      await click('#sp-ramped');
      const last = '.sp-point >> nth=3';
      const { x, y } = await page.locator(last).boundingBox();
      await page.mouse.move(x + 7, y + 7);
      await page.mouse.down();
      await page.mouse.move(x + 7, y - 13, { steps: 3 });
      await page.mouse.up();
      const speedOfLast = async () => +(await page.locator(last).getAttribute('aria-valuenow'));
      assert.ok((await speedOfLast()) > 1.5, 'the point was dragged up');
      // Where the mouse is exactly depends on the computer's fonts: what is recorded doesn't.
      await click('#sp-shapes button:has-text("Slow moment")');
      await page.locator(last).focus();
      for (const k of ['ArrowUp', 'ArrowUp', 'ArrowRight']) await key(k);
      assert.ok((await speedOfLast()) > 1.1);
      await click('#sp-apply');
      const [picture, sound] = await pair(page);
      assert.deepStrictEqual(picture.ramp, sound.ramp, 'its sound goes along');
      const speeds = picture.ramp.map((p) => p.v);
      assert.deepStrictEqual(speeds.slice(0, 3), [1, 0.25, 0.25]);
      assert.ok(speeds[3] > 1.1, 'and so does a point moved with the keys');
      assert.ok(picture.len > before.len + 1);
    },
  ],
  [
    'play it backwards from its menu, and play over it',
    async ({ page, click, key, wait }) => {
      const [{ id, len }] = await pair(page);
      await click(`.tl-clip[data-id="${id}"]`, { button: 'right' });
      await click('.menu-item:has-text("Play backwards")');
      const [picture, sound] = await pair(page);
      assert.deepStrictEqual([picture.back, sound.back], [true, true]);
      assert.ok(Math.abs(picture.len - len) < 1e-6, 'it lasts as long as before');
      await page.evaluate((start) => window.__wavecut.view.modes.timeline.seek(start + 1), START);
      await key('Space');
      await wait((t) => window.__wavecut.tl.playhead > t, START + 1.5);
      await key('Space');
      for (let i = 0; i < 3; i++) await key('Control+z');
      assert.strictEqual((await pair(page))[0], undefined);
      await key('Home');
    },
  ],
];
