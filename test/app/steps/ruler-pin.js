'use strict';
// With many tracks, the ruler stays at the top while the tracks scroll, so the
// playhead can still be dragged.

module.exports = [
  [
    'scroll down many tracks and still click the ruler',
    async ({ page, click, key }) => {
      for (let i = 0; i < 6; i++) await click('#t-add-video');
      const gap = await page.evaluate(() => {
        const body = document.getElementById('tl-body');
        body.scrollTop = body.scrollHeight;
        body.dispatchEvent(new Event('scroll'));
        return document.getElementById('tl-ruler').getBoundingClientRect().top - body.getBoundingClientRect().top;
      });
      if (Math.abs(gap) > 1) throw new Error(`the ruler is ${gap}px from the top`);
      const box = await page.locator('#tl-ruler').boundingBox();
      const x = await page.evaluate(
        () => document.getElementById('tl-content').getBoundingClientRect().left + 0.5 * window.__wavecut.tl.zoom,
      );
      await page.mouse.click(x, box.y + box.height / 2);
      for (let i = 0; i < 6; i++) await key('Control+z');
      await page.evaluate(() => {
        const body = document.getElementById('tl-body');
        body.scrollTop = 0;
        body.dispatchEvent(new Event('scroll'));
      });
    },
  ],
];
