'use strict';
// Tracks: adding, resizing, renaming, the switches on each, removing; files
// dropped from the computer landing on the timeline; dragging the In and Out marks.

const head = (id) => `.tl-head[data-head="${id}"]`;
const switchOn = (id, field) => `${head(id)} .tl-switch[data-field="${field}"]`;

module.exports = [
  [
    'add tracks',
    async ({ click }) => {
      await click('#t-add-video');
      await click('#t-add-audio');
      await click('#t-add-audio');
    },
  ],
  [
    'make tracks taller and shorter',
    async ({ page }) => {
      await page.locator(head('V1')).evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const v1 = await page.locator(head('V1')).boundingBox();
      await page.mouse.move(v1.x + 20, v1.y + v1.height / 2);
      await page.keyboard.down('Alt');
      await page.mouse.wheel(0, -100);
      await page.mouse.wheel(0, -100);
      await page.keyboard.up('Alt');
      await page.locator(head('A1')).evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const a1 = await page.locator(head('A1')).boundingBox();
      await page.mouse.move(a1.x + 20, a1.y + a1.height - 2);
      await page.mouse.down();
      await page.mouse.move(a1.x + 20, a1.y + a1.height - 20, { steps: 4 });
      await page.mouse.up();
    },
  ],
  [
    'rename a track',
    async ({ doubleClick, type }) => {
      await doubleClick(`${head('V1')} .tl-head-name`);
      await type('.tl-head-input', 'Main');
    },
  ],
  [
    'mute, solo, lock and hide',
    async ({ click }) => {
      await click(switchOn('A2', 'mute'));
      await click(switchOn('A1', 'solo'));
      await click(switchOn('V2', 'lock'));
      await click(switchOn('V3', 'hide'));
    },
  ],
  [
    'remove an empty track, and not one with clips',
    async ({ click }) => {
      await click(head('A5'), { button: 'right' });
      await click('.menu-item:has-text("Delete")');
      await click(head('V1'), { button: 'right' });
      await click('.menu-item:has-text("Delete")');
    },
  ],
  [
    'undo the track changes',
    async ({ key }) => {
      for (let i = 0; i < 3; i++) await key('Control+z');
    },
  ],
  [
    'files dropped on a track land there',
    async ({ page, files, wait }) => {
      const song = files.find((f) => f.endsWith('song.wav'));
      await page.evaluate(
        ([f]) => {
          const lane = document.querySelector('[data-track="A3"]').getBoundingClientRect();
          const left = document.getElementById('tl-content').getBoundingClientRect().left;
          window.__oberon.placeDropped([f], { x: left + 30 * window.__oberon.tl.zoom, y: lane.top + 5 });
        },
        [song],
      );
      await wait(() => window.__oberon.tl.clips.some((c) => c.track === 'A3'));
    },
  ],
  [
    'drag the In and Out marks',
    async ({ key, page }) => {
      for (const k of ['Home', 'Shift+ArrowRight', 'i', 'Shift+ArrowRight', 'Shift+ArrowRight', 'o']) await key(k);
      await page.locator('#tl-ruler').scrollIntoViewIfNeeded();
      // Along the ruler, from each handle to a time.
      const slide = async (handle, seconds) => {
        const box = await page.locator(handle).boundingBox();
        const x = await page.evaluate(
          (t) => document.getElementById('tl-content').getBoundingClientRect().left + t * window.__oberon.tl.zoom,
          seconds,
        );
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(x, box.y + box.height / 2, { steps: 6 });
        await page.mouse.up();
      };
      await slide('.tl-mark.in', 0.02);
      await slide('.tl-mark.out', 1.2);
    },
  ],
];
