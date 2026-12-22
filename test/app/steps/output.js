'use strict';
// Playing the edit and exporting it.
const fs = require('node:fs');
const path = require('node:path');
const { row } = require('./places');

const playing = [
  [
    'play and stop',
    async ({ key, wait }) => {
      await key('Home');
      await key('Space');
      await wait(() => window.__wavecut.tl.playhead > 0.7);
      await key('Space');
      await key('Home');
    },
  ],
  [
    'play a source clip',
    async ({ click, key, wait }) => {
      await click(row('one.mp4'));
      await key('Space');
      await wait(() => window.__wavecut.src.time > 0.5);
      await key('Space');
      await key('Home');
    },
  ],
];

const exportTo =
  (file, settings, range = 'marks') =>
  async ({ page, dir, key, choose, click, wait, saveExportTo }) => {
    const out = path.join(dir, file);
    // Only half a second of the edit: effects are slow without a graphics card.
    for (const k of [
      'Shift+Digit4',
      'Home',
      'Shift+ArrowRight',
      'i',
      'Shift+ArrowRight',
      'Shift+ArrowRight',
      'Shift+ArrowRight',
      'o',
    ])
      await key(k);
    await key('Control+m');
    await click(`.ex-range:has([value="${range}"])`);
    for (const [name, value] of Object.entries(settings)) await choose(`#ex-${name}`, value);
    await saveExportTo(out);
    await click('#ex-go');
    await wait(() => ['done', 'failed'].includes(document.getElementById('export').dataset.stage));
    const trouble = await page.textContent('#ex-error');
    if (trouble) throw new Error(trouble);
    await click('.ex-stage:visible .ex-close');
    return out;
  };

// Marks are set, but the whole timeline was chosen: the sound must run to its end.
async function exportWhole(user) {
  const out = await exportTo('whole.wav', { format: 'wav' }, 'all')(user);
  const seconds = await user.page.evaluate(() => {
    const ends = window.__wavecut.tl.clips.map((c) => c.start + c.out - c.in);
    return Math.max(...ends);
  });
  const bytes = fs.statSync(out).size - seconds * 48000 * 6; // 24-bit stereo
  if (Math.abs(bytes) > 2000) throw new Error(`the export is not ${seconds} s long`);
  return out;
}

const exporting = [
  ['export a video', exportTo('edit.mp4', { format: 'h264', size: '720', rate: '24/1' })],
  ['export the sound', exportTo('edit.wav', { format: 'wav' })],
  ['export the whole timeline while a part is marked', exportWhole],
];

module.exports = [...playing, ...exporting];
