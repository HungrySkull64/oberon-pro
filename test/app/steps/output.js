'use strict';
// Playing the edit and exporting it.
const fs = require('node:fs');
const { exportTo } = require('./export-to');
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
  [
    'export a video without the graphics card',
    exportTo('edit-2.mp4', { format: 'h264', size: '720', rate: '24/1', encoder: 'processor' }),
  ],
  ['export the sound', exportTo('edit.wav', { format: 'wav' })],
  ['export the whole timeline while a part is marked', exportWhole],
];

module.exports = [...playing, ...exporting];
