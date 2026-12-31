'use strict';
// Touch up on a small video whose sound is a few bursts with quiet between them.
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { ffmpegPath } = require('../../../src/main/ffmpeg');

// Sound at 2 to 4 and 7 to 9 seconds, of 12.
function makeTalk(file) {
  const sound = "aevalsrc='0.2*sin(1400*t)*(between(t,2,4)+between(t,7,9))':s=48000:d=12";
  const input = (source) => ['-f', 'lavfi', '-i', source];
  const codecs = ['-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac'];
  execFileSync(ffmpegPath(), [
    ...['-v', 'error', '-y'],
    ...input('testsrc2=s=640x360:r=30:d=12'),
    ...input(sound),
    ...codecs,
    file,
  ]);
}

const pieces = (page) =>
  page.evaluate(() =>
    window.__oberon.tl.clips
      .filter((c) => c.m.name === 'talk.mp4')
      .map((c) => ({ track: c.track, in: c.in, out: c.out, tout: c.tout, effects: c.effects.map((e) => e.type) }))
      .sort((a, b) => a.in - b.in),
  );

module.exports = [
  [
    'look at what Touch up would cut, and close it',
    async ({ page, dir, click, key, wait }) => {
      const file = path.join(dir, 'talk.mp4');
      makeTalk(file);
      await page.evaluate((f) => window.__oberon.addMedia([f]), file);
      await wait(() => window.__oberon.media.every((m) => m.info && (!m.info.audio || m.peaks)));
      await page.evaluate(() => window.__oberon.showPanel('media'));
      await key('Control+Shift+a');
      await click('#bin-list li:has-text("talk.mp4")');
      await click('#t-touchup');
      await wait(() => document.getElementById('tu-listening').hidden);
      const note = await page.textContent('#tu-note');
      assert.ok(!/could not/.test(note), note);
      await key('Escape');
      assert.strictEqual((await pieces(page)).length, 0);
    },
  ],
  [
    'touch it up, then undo it',
    async ({ page, click, key, wait }) => {
      await key('Shift+T');
      await click('#tu-slips'); // go by the sound alone
      await click('#tu-go');
      await wait(() => document.getElementById('touchup').hidden); // nothing in it is too loud
      const made = await pieces(page);
      assert.strictEqual(made.length, 4, 'two pieces, each a picture and a sound');
      assert.ok(made[0].in > 1.5 && made[3].out < 10.5, 'the loose ends are gone');
      assert.ok(made[2].in - made[0].out > 2.3, 'the pause is short');
      assert.deepStrictEqual(made.find((c) => c.track[0] === 'V').effects, ['backdrop']);
      assert.deepStrictEqual(made.find((c) => c.track[0] === 'A').effects, ['rescue']);
      assert.ok(made[3].tout > 1, 'it fades out');
      await key('Control+z');
      assert.strictEqual((await pieces(page)).length, 0);
      await key('Home');
    },
  ],
];
