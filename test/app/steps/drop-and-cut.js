'use strict';
// Seeing where files from the computer will land, and the Cut tool cutting one
// layer or a linked pair.

// A point on a linked picture clip that isn't covered by anything, near its
// middle: { x, y }.
const onLinkedPicture = (page) =>
  page.evaluate(() => {
    for (const c of window.__wavecut.tl.clips.filter((x) => x.link && x.track.startsWith('V'))) {
      const el = document.querySelector(`.tl-clip[data-id="${c.id}"]`);
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      if (r.width > 60 && document.elementFromPoint(at.x, at.y).closest('.tl-clip') === el) return at;
    }
    throw new Error('no linked picture to click');
  });

module.exports = [
  [
    'drag a video in from the computer and see where it will land',
    async ({ page }) => {
      const seen = await page.evaluate(() => {
        const lanes = document.getElementById('tl-lanes');
        const lane = lanes.querySelector('[data-track="V2"]');
        lane.scrollIntoView({ block: 'center' });
        const r = lane.getBoundingClientRect();
        const left = document.getElementById('tl-content').getBoundingClientRect().left;
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File([''], 'clip.mp4', { type: 'video/mp4' }));
        const at = { clientX: left + 40 * window.__wavecut.tl.zoom, clientY: r.top + 5, bubbles: true, dataTransfer };
        lane.dispatchEvent(new DragEvent('dragover', at));
        const ghosts = [...document.querySelectorAll('.tl-ghost')].map((g) => [g.textContent, g.className]);
        const lit = [...lanes.querySelectorAll('.drop')].map((l) => l.dataset.track);
        lane.dispatchEvent(new DragEvent('dragleave', { ...at, relatedTarget: null }));
        return { ghosts, lit, after: document.querySelectorAll('.tl-ghost').length };
      });
      const want = {
        ghosts: [
          ['1 video', 'tl-ghost video guess'],
          ['', 'tl-ghost audio guess'],
        ],
        lit: ['V2', 'A2'],
        after: 0,
      };
      if (JSON.stringify(seen) !== JSON.stringify(want)) throw new Error(`drop ghost: ${JSON.stringify(seen)}`);
    },
  ],
  [
    'cut only the picture with Alt and the Cut tool',
    async ({ key, page }) => {
      await key('Escape');
      for (let i = 0; i < 4; i++) await key('='); // room to cut a short clip in the middle
      await key('c');
      const at = await onLinkedPicture(page);
      await page.keyboard.down('Alt');
      await page.mouse.click(at.x, at.y);
      await page.keyboard.up('Alt');
    },
  ],
  [
    'cut a picture and its sound with a plain click',
    async ({ key, page }) => {
      const at = await onLinkedPicture(page);
      await page.mouse.click(at.x, at.y);
      await key('v');
      await key('\\');
    },
  ],
];
