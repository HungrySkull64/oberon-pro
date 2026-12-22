'use strict';
// Picking several clips with a box, and the clip right-click menu.
const menu = (label) => `.menu-item:has-text("${label}")`;
// The first linked picture clip on the timeline, as a selector.
const linkedPicture = (page) =>
  page.evaluate(() => {
    const c = window.__wavecut.tl.clips.find((x) => x.link && x.track.startsWith('V'));
    return `.tl-clip[data-id="${c.id}"]`;
  });
const halves = (page, sel) =>
  page.evaluate((s) => {
    const { tl } = window.__wavecut;
    const id = +document.querySelector(s).dataset.id;
    const c = tl.clips.find((x) => x.id === id);
    return [id, tl.clips.find((x) => x !== c && x.m === c.m && x.start === c.start && x.track.startsWith('A')).id];
  }, sel);

module.exports = [
  [
    'draw a box to pick several clips',
    async ({ key, drag, page }) => {
      await key('Escape');
      await page.locator('[data-track="V4"]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await drag(['V4', 0.05], ['A1', 0.6]);
    },
  ],
  [
    'right-click a clip and unlink its picture and sound',
    async ({ click, key, page }) => {
      await key('Escape');
      const pic = await linkedPicture(page);
      await page.evaluate((s) => (window.__unlinked = s), pic);
      await click(pic, { button: 'right' });
      await click(menu('Unlink picture and sound'));
    },
  ],
  [
    'link them again with the button',
    async ({ click, key, page }) => {
      const pic = await page.evaluate(() => window.__unlinked);
      const [, sound] = await halves(page, pic);
      await key('Escape');
      await click(pic);
      await click(`.tl-clip[data-id="${sound}"]`, { modifiers: ['Shift'] });
      // The bar above the timeline scrolls sideways when it's full: bring the
      // button clear of the panel's edge first.
      await page.locator('#t-unlink').evaluate((el) => el.scrollIntoView({ inline: 'center' }));
      await click('#t-unlink');
    },
  ],
  [
    'right-click to cut a clip where you clicked',
    async ({ click, key, page }) => {
      await key('Escape');
      const pic = await linkedPicture(page);
      await click(pic, { button: 'right', position: { x: 12, y: 34 } }); // below any fade's handle
      await click(menu('Cut here'));
    },
  ],
  [
    'right-click empty space to select everything after a point',
    async ({ clickAt, click }) => {
      await clickAt(['V4', 0.3]);
      await click('[data-track="V4"]', { button: 'right', position: { x: 20, y: 10 } });
      await click(menu('Select everything after'));
    },
  ],
];
