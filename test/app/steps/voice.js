'use strict';
// Recording a voice, with a made-up microphone that beeps (harness.js).
const assert = require('node:assert');

const stage = (want) => document.getElementById('voice').dataset.stage === want;
const voiceClip = (page) =>
  page.evaluate(() => {
    const c = window.__wavecut.tl.clips.find((x) => x.m.name === 'Voice 1.wav');
    return c && { start: c.start, len: c.out - c.in };
  });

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
];
