'use strict';
/* global prog, soundSettings, trackHeard, clipEnd, selectionChanged, programSeek */
// Changing the sound while it plays: it is made again at once, and playing goes on.
const assert = require('node:assert');

// Waits until the sound queued for the clip was made with the settings it has now.
const caughtUp = (wait, id) =>
  wait((n) => {
    const a = prog.audio.get(n);
    return prog.playing && a && a.queued.length && soundSettings(a.clip).every((x, i) => x === a.settings[i]);
  }, id);

module.exports = [
  [
    'change the volume and mute a track while playing',
    async ({ page, key, click, wait }) => {
      const { id, track } = await page.evaluate(() => {
        const { tl, media, TRACKS, addClip } = window.__wavecut;
        const track = TRACKS.find((t) => t.kind === 'audio' && trackHeard(t.id) && !t.lock).id;
        const c = addClip(
          media.find((m) => m.name === 'slow.wav'),
          track,
          tl.clips.reduce((end, x) => Math.max(end, clipEnd(x)), 0),
        );
        tl.selected = new Set([c.id]);
        selectionChanged();
        programSeek(c.start);
        return { id: c.id, track: c.track };
      });
      await key('Space');
      await caughtUp(wait, id);
      await click('.lib-tabs button:has-text("Sound")');
      await page.locator('.lib-tile', { hasText: 'Volume' }).first().dblclick();
      await caughtUp(wait, id);
      const mute = `.tl-head[data-head="${track}"] .tl-switch:text-is("M")`;
      await click(mute);
      await caughtUp(wait, id);
      assert.strictEqual(await page.evaluate((n) => prog.audio.get(n).settings[0], id), false, 'it is silent');
      await click(mute);
      await caughtUp(wait, id);
      await key('Space');
      for (let i = 0; i < 4; i++) await key('Control+z');
      await key('Home');
    },
  ],
];
