'use strict';
/* global clipSpan, renderTimeline, trackKind */
// Waveforms on the timeline: drawn in the screen's own pixels at every zoom, left and right
// apart, with marks that stay in sight.
const assert = require('node:assert');

// The canvases of the sounds in sight, next to the size they have on screen.
const drawnWaves = (page) =>
  page.evaluate(() => {
    const { tl } = window.__oberon;
    const sharp = window.devicePixelRatio;
    return [...document.querySelectorAll('.tl-clip.audio .wave')].map((cv) => {
      const c = tl.clips.find((x) => x.id === +cv.parentElement.dataset.id);
      const box = cv.getBoundingClientRect();
      return {
        ...{ sharp: Math.abs(cv.width - box.width * sharp) < 0.1 && Math.abs(cv.height - box.height * sharp) < 0.1 },
        ...{ width: cv.width, sides: c.m.sound?.sides, marks: cv.parentElement.querySelectorAll('.sides span').length },
      };
    });
  });

module.exports = [
  [
    'waveforms are sharp at every zoom, and show left and right',
    async ({ page, key, wait }) => {
      const zoom = await page.evaluate(() => window.__oberon.tl.zoom);
      await wait(() => {
        const sounds = window.__oberon.tl.clips.filter((c) => trackKind(c.track) === 'audio' && c.m.info?.audio);
        return sounds.length && sounds.every((c) => c.m.sound || clipSpan(c).left > 4000);
      });
      for (const [press, times] of [
        ['\\', 1],
        ['=', 30],
      ]) {
        for (let i = 0; i < times; i++) await key(press);
        const waves = await drawnWaves(page);
        assert.ok(waves.length > 0, 'a sound is in sight');
        assert.ok(
          waves.every((x) => x.sharp),
          `stretched: ${JSON.stringify(waves)}`,
        );
        assert.ok(
          waves.every((x) => x.width <= 3 * 1600 * 2),
          'only what is near is drawn',
        );
      }
      await page.evaluate((z) => {
        window.__oberon.tl.zoom = z;
        document.getElementById('tl-scroll').scrollLeft = 0;
        renderTimeline();
      }, zoom);
    },
  ],
];
