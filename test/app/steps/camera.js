'use strict';
// Filming yourself, with a made-up camera and microphone (harness.js).
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ready = () => !document.getElementById('rec-start').disabled;
const canTurnOn = () => !document.getElementById('rec-on').disabled;
const stage = (want) => document.getElementById('recorder').dataset.stage === want;
const filmClips = (page) =>
  page.evaluate(() => {
    const { tl } = window.__oberon;
    return tl.clips
      .filter((c) => c.m.name.startsWith('Camera'))
      .map((c) => ({ use: c.use, start: c.start, len: c.out - c.in, size: c.effects[0]?.params.scale }));
  });
const recordings = (dir) => fs.readdirSync(path.join(dir, 'Oberon Pro Recordings')).filter((f) => !/^Voice/.test(f));

async function openCamera({ click, choose, wait }) {
  await click('#t-record');
  await wait(canTurnOn);
  await choose('#rec-camera', { index: 1 });
  await click('#rec-on');
  await wait(ready);
}

// How many microphones, cameras and screens are on, and how many ever were.
const turnedOn = (page) =>
  page.evaluate(() => {
    const tracks = window.streams.flatMap((s) => s.getTracks());
    return { now: tracks.filter((t) => t.readyState === 'live').length, ever: tracks.length };
  });

module.exports = [
  [
    'the microphone and camera are on only between Turn on and Cancel',
    async ({ page, click, choose, key, wait }) => {
      const { now, ever } = await turnedOn(page);
      assert.strictEqual(now, 0, 'everything used before is off');
      await click('#t-record');
      await wait(canTurnOn);
      await choose('#rec-camera', { index: 1 });
      await page.waitForTimeout(300);
      assert.deepStrictEqual(await turnedOn(page), { now: 0, ever }, 'picking turns nothing on');
      assert.match(await page.locator('#rec-notice').textContent(), /are off/);
      await key('Escape');
      assert.deepStrictEqual(await turnedOn(page), { now: 0, ever });
      await click('#t-record');
      await wait(canTurnOn);
      await click('#rec-on');
      await wait(ready);
      assert.deepStrictEqual(await turnedOn(page), { now: 2, ever: ever + 2 });
      assert.match(await page.locator('#rec-notice').textContent(), /On now: microphone and camera/);
      await click('#rec-cancel');
      assert.strictEqual((await turnedOn(page)).now, 0, 'Cancel turns them off');
    },
  ],
  [
    'film yourself in the corner of the edit, then undo it',
    async (user) => {
      const { page, dir, click, key, wait } = user;
      await key('Home');
      await page.evaluate(() => {
        const { addClip, media } = window.__oberon;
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
      // Its waveform too: the sequence's length is measured again when that arrives.
      await wait(() => window.__oberon.tl.clips.some((c) => c.m.name === 'Camera 1.mp4' && c.m.peaks));
      const clips = await filmClips(page);
      assert.deepStrictEqual(clips.map((c) => c.use).sort(), ['audio', 'video']);
      assert.ok(clips.every((c) => c.start === 0 && c.len > 0.8 && c.len < 10));
      assert.ok(clips.find((c) => c.use === 'video').size < 60, 'in the corner');
      assert.deepStrictEqual(recordings(dir), ['Camera 1.mp4']);
      assert.strictEqual(await page.locator('#rec-self').isVisible(), false);
      assert.strictEqual((await turnedOn(page)).now, 0, 'stopping turns them off');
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
      assert.strictEqual((await turnedOn(page)).now, 0, 'so does throwing it away');
      await page.waitForTimeout(300);
      assert.deepStrictEqual(await filmClips(page), []);
      assert.deepStrictEqual(recordings(dir), ['Camera 1.mp4']);
    },
  ],
];
