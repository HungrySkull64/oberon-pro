'use strict';
// Filming yourself, with a made-up camera and microphone (harness.js).
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ready = () => !document.getElementById('rec-start').disabled;
const stage = (want) => document.getElementById('recorder').dataset.stage === want;
const filmClips = (page) =>
  page.evaluate(() => {
    const { tl } = window.__wavecut;
    return tl.clips
      .filter((c) => c.m.name.startsWith('Camera'))
      .map((c) => ({ use: c.use, start: c.start, len: c.out - c.in, size: c.effects[0]?.params.scale }));
  });
const recordings = (dir) => fs.readdirSync(path.join(dir, 'WaveCut Pro Recordings')).filter((f) => !/^Voice/.test(f));

async function openCamera({ click, choose, wait }) {
  await click('#t-record');
  await wait(ready);
  await choose('#rec-camera', { index: 1 });
  await wait(ready);
}

module.exports = [
  [
    'film yourself in the corner of the edit, then undo it',
    async (user) => {
      const { page, dir, click, key, wait } = user;
      await key('Home');
      await page.evaluate(() => {
        const { addClip, media } = window.__wavecut;
        addClip(
          media.find((m) => m.name === 'one.mp4'),
          'V1',
          0,
        );
      });
      await openCamera(user);
      assert.ok(await page.locator('#rec-self').isVisible(), 'you see yourself');
      await click('#rec-start');
      await wait(stage, 'on');
      await page.waitForTimeout(1000);
      await key('Space');
      await wait(() => window.__wavecut.tl.clips.some((c) => c.m.name === 'Camera 1.mp4'));
      const clips = await filmClips(page);
      assert.deepStrictEqual(clips.map((c) => c.use).sort(), ['audio', 'video']);
      assert.ok(clips.every((c) => c.start === 0 && c.len > 0.8 && c.len < 10));
      assert.ok(clips.find((c) => c.use === 'video').size < 60, 'in the corner');
      assert.deepStrictEqual(recordings(dir), ['Camera 1.mp4']);
      assert.strictEqual(await page.locator('#rec-self').isVisible(), false);
      await key('Control+z');
      await key('Control+z');
    },
  ],
  [
    'film yourself and throw it away',
    async (user) => {
      const { page, dir, click, wait } = user;
      await openCamera(user);
      await click('#rec-start');
      await wait(stage, 'on');
      await click('#rec-drop');
      await page.waitForTimeout(300);
      assert.deepStrictEqual(await filmClips(page), []);
      assert.deepStrictEqual(recordings(dir), ['Camera 1.mp4']);
    },
  ],
];
