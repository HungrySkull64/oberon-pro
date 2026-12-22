'use strict';
// Recording a voice, with a made-up microphone that beeps (harness.js).
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const stage = (want) => document.getElementById('voice').dataset.stage === want;
const voiceClip = (page) =>
  page.evaluate(() => {
    const c = window.__wavecut.tl.clips.find((x) => x.m.name === 'Voice 1.wav');
    return c && { start: c.start, len: c.out - c.in };
  });

const recordings = (dir) => fs.readdirSync(path.join(dir, 'WaveCut Pro Recordings'));

module.exports = [
  [
    'record a voice while the edit plays, then undo it',
    async ({ page, click, key, wait }) => {
      await key('Home');
      await click('#t-voice');
      await wait(() => !document.getElementById('vo-start').disabled);
      await click('#vo-start');
      await wait(stage, 'on');
      await wait(() => window.__wavecut.tl.playhead > 1);
      await key('Space');
      await wait(() => window.__wavecut.tl.clips.some((c) => c.m.name === 'Voice 1.wav'));
      const { start, len } = await voiceClip(page);
      assert.ok(start === 0 && len > 0.5, `${len} s from ${start}`);
      await wait(() => window.__wavecut.media.find((m) => m.name === 'Voice 1.wav').peaks);
      const loud = await page.evaluate(() =>
        Math.max(...window.__wavecut.media.find((m) => m.name === 'Voice 1.wav').peaks),
      );
      assert.ok(loud > 0.1, 'the beeps are in it');
      await key('Control+z');
    },
  ],
  [
    'start recording a voice and throw it away',
    async ({ page, click, wait }) => {
      await click('#t-voice');
      await wait(() => !document.getElementById('vo-start').disabled);
      await click('#vo-start');
      await wait(stage, 'on');
      await click('#vo-drop');
      assert.strictEqual(await voiceClip(page), undefined);
      assert.strictEqual(await page.locator('#voice').isVisible(), false);
    },
  ],
  [
    'stop a voice before it starts, which leaves no file',
    async ({ page, dir, click, key, wait }) => {
      const before = recordings(dir);
      await click('#t-voice');
      await wait(() => !document.getElementById('vo-start').disabled);
      await click('#vo-start');
      // The moment its file is asked for, just as the countdown ends.
      await page.evaluate(
        () =>
          new Promise((done) => {
            const says = document.getElementById('vo-says');
            new MutationObserver(() => {
              if (says.textContent !== 'Recording in 1') return;
              setTimeout(() => {
                document.getElementById('vo-stop').click();
                done();
              }, 702);
            }).observe(says, { childList: true });
          }),
      );
      await page.waitForTimeout(300);
      assert.deepStrictEqual(recordings(dir), before);
      await key('Home');
    },
  ],
];
