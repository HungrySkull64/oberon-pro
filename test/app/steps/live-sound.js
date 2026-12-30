'use strict';
/* global prog, trackHeard, clipEnd, selectionChanged, programSeek */
// Changing the sound while it plays: it is made again at once, and playing goes on.
const assert = require('node:assert');

// Waits until the sound that is queued was made with the settings of now.
const caughtUp = (wait, before) =>
  wait((n) => prog.playing && prog.sound?.changed > n && prog.sound.queued.length > 0, before);
const lastChange = (page) => page.evaluate(() => prog.sound?.changed ?? -Infinity);

module.exports = [
  [
    'change the volume and mute a track while playing',
    async ({ page, key, click, wait }) => {
      const heard = await page.evaluate(() =>
        window.__oberon.TRACKS.find((t) => t.kind === 'audio' && trackHeard(t.id)),
      );
      const undone = await page.evaluate(() => window.__oberon.tl.undo.length);
      const onHead = (field) => `.tl-head[data-head="${heard.id}"] .tl-switch[data-field="${field}"]`;
      if (heard.lock) await click(onHead('lock'));
      await page.evaluate((track) => {
        const { tl, media, addClip } = window.__oberon;
        const c = addClip(
          media.find((m) => m.name === 'slow.wav'),
          track,
          tl.clips.reduce((end, x) => Math.max(end, clipEnd(x)), 0),
        );
        tl.selected = new Set([c.id]);
        selectionChanged();
        programSeek(c.start);
      }, heard.id);
      await key('Space');
      await wait(() => prog.playing && prog.sound.queued.length > 0);
      let before = await lastChange(page);
      await click('.lib-tabs button:has-text("Sound")');
      await page.locator('.lib-tile', { hasText: 'Volume' }).first().dblclick();
      await caughtUp(wait, before);
      before = await lastChange(page);
      await click(onHead('mute'));
      await caughtUp(wait, before);
      assert.strictEqual(await page.evaluate((id) => trackHeard(id), heard.id), false, 'it is silent');
      before = await lastChange(page);
      await click(onHead('mute'));
      await caughtUp(wait, before);
      await key('Space');
      while ((await page.evaluate(() => window.__oberon.tl.undo.length)) > undone) await key('Control+z');
      await key('Home');
    },
  ],
];
