'use strict';
// 10-bit video keeps its shades: through a strong grade, inside another sequence, over a
// change of clips, and into a 10-bit file.
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('node:child_process');
const path = require('node:path');
const { ffmpegPath } = require('../../../src/main/ffmpeg');
const { exportTo } = require('./export-to');
const { effect, row } = require('./places');

// A soft sky: 80 steps of 10 bits from left to right, only 20 of 8 bits.
function makeSky(file) {
  const sky = "color=gray:s=640x360:r=30:d=2,format=yuv420p10le,geq=lum='420+80*X/W':cb=560:cr=480";
  const lossless = ['-c:v', 'libx264', '-qp', '0', '-pix_fmt', 'yuv420p10le'];
  execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-f', 'lavfi', '-i', sky, ...lossless, file]);
}

// How many different shades there are along the middle of a video's first picture.
function shadesIn(file) {
  const [w, h] = [1280, 720];
  const grey = ['-frames:v', '1', '-vf', 'extractplanes=y,format=gray16le', '-f', 'rawvideo', '-'];
  const bytes = execFileSync(ffmpegPath(), ['-v', 'error', '-i', file, ...grey], { maxBuffer: 2 ** 24 });
  const middle = Array.from({ length: w }, (_, x) => bytes.readUInt16LE(((h / 2) * w + x) * 2));
  return new Set(middle).size;
}

const newSequence = async ({ page, click, wait }) => {
  const before = await page.evaluate(() => window.__wavecut.sequences.length);
  await click('#bin-sequence');
  await wait((n) => window.__wavecut.sequences.length === n + 1, before);
  return page.evaluate(() => window.__wavecut.stage.now.name);
};

let sky = null; // the name of the sequence with the sky

module.exports = [
  [
    'a 10-bit video, graded hard, in a sequence of its own',
    async (user) => {
      const { page, dir, click, drag, key, wait } = user;
      const file = path.join(dir, 'sky.mp4');
      makeSky(file);
      sky = await newSequence(user);
      await page.evaluate((f) => window.__wavecut.addMedia([f]), file);
      await wait(() => window.__wavecut.media.find((m) => m.name === 'sky.mp4')?.thumb);
      await drag(row('sky.mp4'), ['V1', 0]);
      await page.evaluate(() => window.__wavecut.showPanel('effects'));
      await click('.lib-tabs [data-tab="video"]');
      await page.fill('.lib-find', 'Levels');
      await page.dblclick(effect('Levels'));
      await page.press('.lib-find', 'Escape');
      await page.evaluate(() => {
        const [levels] = window.__wavecut.tl.clips[0].effects;
        Object.assign(levels.params, { black: 40, white: 58 });
      });
      await key('Home');
    },
  ],
  [
    'its shades come through another sequence into a 10-bit file',
    async (user) => {
      const { page, drag } = user;
      await newSequence(user);
      await drag(row(sky), ['V1', 0]);
      const settings = { format: 'hevc10', size: '720', quality: 'best', encoder: 'processor' };
      const out = await exportTo('sky', settings)(user);
      const about = spawnSync(ffmpegPath(), ['-hide_banner', '-i', out]).stderr.toString();
      assert.match(about, /hevc \(Main 10\).*yuv420p10le/);
      const shades = shadesIn(out);
      assert.ok(shades > 150, `only ${shades} shades`);
      assert.strictEqual(await page.evaluate(() => window.__wavecut.media.at(-1).info.video.depth), 10);
      return out;
    },
  ],
];
