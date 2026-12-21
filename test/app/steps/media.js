'use strict';
// Filling the media bin, then building an edit from it.
const { row, press } = require('./places');

const importing = [
  [
    'import clips',
    async ({ page, files, wait }) => {
      await page.evaluate((f) => window.__wavecut.addMedia(f), files);
      await wait(() =>
        window.__wavecut.media.every((m) => m.info && (!m.info.audio || m.peaks) && (m.kind === 'audio' || m.thumb)),
      );
    },
  ],
  ['sort the bin into folders', ({ click }) => click('#bin-sort')],
  [
    'make a folder and name it',
    async ({ click, type }) => {
      await click('#bin-new');
      await type('.bin-rename', 'Trip');
    },
  ],
  ['drag a clip into the folder', ({ page }) => page.dragAndDrop(row('photo.png'), row('Trip'))],
  [
    'rename with the right-click menu',
    async ({ click, type }) => {
      await click(row('Trip'), { button: 'right' });
      await click('.menu-item:has-text("Rename")');
      await type('.bin-rename', 'Holiday');
    },
  ],
  [
    'close and open a folder',
    async ({ click }) => {
      await click(row('Audio'));
      await click(row('Audio'));
    },
  ],
];

const building = [
  [
    'double-click adds to the end',
    async ({ doubleClick }) => {
      await doubleClick(row('one.mp4'));
      await doubleClick(row('two.mp4'));
    },
  ],
  [
    'drag sound from the bin',
    ({ page }) => page.dragAndDrop(row('song.wav'), '[data-track="A1"]', { targetPosition: { x: 30, y: 20 } }),
  ],
  [
    'drag a photo from the bin',
    ({ page }) => page.dragAndDrop(row('photo.png'), '[data-track="V2"]', { targetPosition: { x: 200, y: 20 } }),
  ],
  [
    'mark a source clip',
    async ({ click, clickAt, key }) => {
      await click(row('two.mp4'));
      for (let i = 0; i < 6; i++) await key('Shift+ArrowRight');
      await key('i');
      for (let i = 0; i < 4; i++) await key('Shift+ArrowRight');
      await key('o');
      await clickAt('#tab-timeline');
    },
  ],
  ['insert it', press('Home', 'ArrowDown', ',')],
  ['overwrite with it', press('Home', '.')],
  ['undo and redo', press('Control+z', 'Control+z', 'Control+Shift+z')],
];

module.exports = [...importing, ...building];
