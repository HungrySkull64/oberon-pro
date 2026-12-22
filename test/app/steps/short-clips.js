'use strict';
/* global clipLen */
// Zoomed far out, a short clip is drawn exactly as long as it lasts, not
// stretched past its end by room for its name.

module.exports = [
  [
    'zoom out and see short clips at their true length',
    async ({ page, key }) => {
      for (let i = 0; i < 6; i++) await key('-');
      const off = await page.evaluate(() => {
        const { tl } = window.__wavecut;
        return [...document.querySelectorAll('.tl-clip')]
          .map((el) => {
            const c = tl.clips.find((x) => x.id === +el.dataset.id);
            const want = Math.max(2, clipLen(c) * tl.zoom);
            return [c.id, el.getBoundingClientRect().width - want];
          })
          .filter(([, d]) => Math.abs(d) > 1);
      });
      if (off.length) throw new Error(`clips drawn at the wrong length: ${JSON.stringify(off)}`);
      await key('\\');
    },
  ],
];
